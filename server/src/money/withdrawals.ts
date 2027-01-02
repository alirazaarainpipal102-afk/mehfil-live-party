import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Admin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { audit } from '../admin/audit.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { once, post } from '../ledger/ledger.js';
import { EXPORT_LIMIT, explained, exportable, inPeriod, lockUser, moneySettings, notify, page, paged, paisa, paymentReference, period, reason, requestId, search, uuid } from './shared.js';

export const OPEN = ['pending', 'under_review', 'approved', 'processing'];
/** A seller request still open after this many hours is shown to the office as late. */
const SELLER_HOURS = 24;
type By = { admin?: string; user?: string };

function validIban(v: string) {
  if (!/^PK\d{2}[A-Z]{4}\d{16}$/.test(v)) return false;
  const digits = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  return BigInt(digits) % 97n === 1n;
}
const requestBody = z.object({
  channel: z.enum(['official', 'seller']), sellerCode: z.string().trim().toUpperCase().max(20).optional(),
  earnings: z.number().int().min(1).max(1e13),
  /** `coins`: a seller sends coins to the person's own wallet, so no account is needed. */
  payoutMethod: z.enum(['jazzcash', 'easypaisa', 'bank_transfer', 'coins']), payoutAccount: z.string().max(40).default('').transform((v) => v.replace(/[\s-]/g, '').toUpperCase()), payoutName: z.string().trim().max(80).default(''),
  requestId,
}).refine((b) => (b.channel === 'seller') === !!b.sellerCode, { path: ['sellerCode'], error: 'choose a seller for the seller channel only' })
  .refine((b) => b.payoutMethod !== 'coins' || b.channel === 'seller', { path: ['payoutMethod'], error: 'only a seller can pay in coins' })
  .refine((b) => b.payoutMethod === 'coins' || b.payoutName.length >= 3, { path: ['payoutName'], error: 'is too short' })
  .refine((b) => b.payoutMethod === 'coins' || (b.payoutMethod === 'bank_transfer' ? validIban(b.payoutAccount) : /^03\d{9}$/.test(b.payoutAccount)), { path: ['payoutAccount'], error: 'use a mobile account number such as 03001234567, or a Pakistani IBAN for a bank' });

/** Moves withdrawals between states. Every change is one database transaction with its ledger entry and its history line. */
@Injectable()
export class Withdrawals {
  constructor(@Inject(Db) readonly db: Db) {}

  event(tx: Sql, id: string, from: string | null, to: string, by: By, note?: string) {
    return tx.query('INSERT INTO withdrawal_events (withdrawal_id, from_status, to_status, admin_id, user_id, note) VALUES ($1,$2,$3,$4,$5,$6)', [id, from, to, by.admin ?? null, by.user ?? null, note ?? null]);
  }
  async lock(tx: Sql, id: string): Promise<Row> {
    const w = await tx.one('SELECT * FROM withdrawals WHERE id = $1 FOR UPDATE', [id]);
    if (!w) throw notFound('Withdrawal');
    return w;
  }
  async move(tx: Sql, w: Row, to: string, by: By, note?: string) {
    await tx.query('UPDATE withdrawals SET status = $2, approved_by = CASE WHEN $2 = \'approved\' THEN $3::uuid ELSE approved_by END WHERE id = $1', [w.id, to, by.admin ?? null]);
    await this.event(tx, w.id, w.status, to, by, note);
  }
  /** Gives the reserved earnings back. */
  async restore(tx: Sql, w: Row, to: 'rejected' | 'cancelled', by: By, note: string) {
    const settle = await post(tx, {
      type: 'withdrawal_restore', reference: `withdrawal:${w.id}:settle`, adminId: by.admin, reason: note, reverses: w.reserve_transaction_id, detail: { withdrawalId: w.id, outcome: to },
      entries: [{ user: w.user_id, account: 'reserved_withdrawal', amount: -w.earnings }, { user: w.user_id, account: 'eligible_earnings', amount: w.earnings }],
    });
    // A claimed reference is freed; the history keeps it.
    await tx.query('UPDATE withdrawals SET status = $2, settle_transaction_id = $3, decision_reason = $4, payment_reference = NULL WHERE id = $1', [w.id, to, settle, note]);
    await this.event(tx, w.id, w.status, to, by, w.payment_reference ? `${note} (claimed payment ${w.payment_reference})` : note);
    if (to === 'rejected') await notify(tx, w.user_id, 'withdrawal', { en: ['Withdrawal rejected', `${note} Your earnings are back in your wallet.`], ur: ['رقم نکالنے کی درخواست مسترد', `${note} آپ کی کمائی واپس والٹ میں آ گئی ہے۔`] }, { withdrawalId: w.id });
    return settle;
  }
  async complete(tx: Sql, w: Row, by: By, paid: { reference: string; paisa: number; proof: string | null }, note?: string) {
    const settle = await post(tx, {
      type: 'withdrawal_paid', reference: `withdrawal:${w.id}:settle`, adminId: by.admin, reason: note, detail: { withdrawalId: w.id, paymentReference: paid.reference, paidPaisa: paid.paisa, usdCents: w.usd_cents },
      entries: [{ user: w.user_id, account: 'reserved_withdrawal', amount: -w.earnings }, { account: 'sys_earnings_paid', amount: w.earnings }],
    });
    // The seller's commission rate at the moment of completion.
    await tx.query(
      `UPDATE withdrawals w SET status = 'completed', settle_transaction_id = $2, payment_reference = $3, paid_paisa = $4, proof_file_id = $5, paid_at = coalesce(paid_at, now()),
         seller_commission_cents = coalesce((SELECT w.usd_cents * payout_commission_bps / 10000 FROM sellers s WHERE s.user_id = w.seller_id), 0) WHERE id = $1`, [w.id, settle, paid.reference, paid.paisa, paid.proof]);
    await this.event(tx, w.id, w.status, 'completed', by, note);
    const n = w.payout_coins?.toLocaleString('en');
    await notify(tx, w.user_id, 'withdrawal', n ? { en: ['Withdrawal completed', `The seller sent ${n} coins to your wallet.`], ur: ['کوائنز مل گئے', `سیلر نے ${n} کوائنز آپ کے والٹ میں بھیج دیے۔`] }
      : { en: ['Withdrawal completed', `Payment reference: ${paid.reference}`], ur: ['رقم بھیج دی گئی', `ادائیگی کا حوالہ: ${paid.reference}`] }, { withdrawalId: w.id });
    return settle;
  }
  tellSeller(tx: Sql, sellerId: string, id: string) {
    return notify(tx, sellerId, 'seller', { en: ['New withdrawal request', 'A customer asked you to pay out a withdrawal.'], ur: ['رقم نکالنے کی نئی درخواست', 'ایک کسٹمر نے آپ سے رقم مانگی ہے۔'] }, { withdrawalId: id });
  }
  /** The person gets exactly the PKR amount promised when they asked. */
  checkAmount(w: Row, paisa: number) {
    if (w.payout_paisa !== null && paisa !== w.payout_paisa) throw conflict('wrong_amount', `Exactly PKR ${(w.payout_paisa / 100).toLocaleString('en')} must be sent for this withdrawal.`);
  }
  /** The proof must be a payout picture from the same administrator or seller. */
  async checkProof(tx: Sql, id: string | undefined, by: By) {
    if (id && !await tx.one(`SELECT 1 FROM private_files WHERE id = $1 AND kind = 'payout_proof' AND (admin_id = $2 OR user_id = $3)`, [id, by.admin ?? null, by.user ?? null])) throw notFound('Proof picture');
  }
}

const MINE = `SELECT w.id, w.channel, s.seller_code AS "sellerCode", s.business_name AS "sellerName", s.contact AS "sellerContact", w.earnings, w.usd_cents AS "usdCents", w.payout_paisa AS "payoutPaisa", w.payout_coins AS "payoutCoins", w.payout_method AS "payoutMethod", w.payout_account AS "payoutAccount", w.payout_name AS "payoutName",
    w.status, w.payment_reference AS "paymentReference", w.paid_paisa AS "paidPaisa", w.paid_at AS "paidAt", w.proof_file_id AS "proofFileId", w.decision_reason AS "decisionReason", w.due_at AS "dueAt", w.created_at AS "createdAt",
    w.channel = 'seller' AND w.status = 'processing' AND w.paid_at IS NOT NULL AS "confirmReceipt", w.status IN ('pending','under_review') AS "canCancel"
  FROM withdrawals w LEFT JOIN sellers s ON s.user_id = w.seller_id WHERE w.user_id = $1`;

@ApiTags('Withdrawals') @ApiBearerAuth()
@Controller('v1/withdrawals')
export class WithdrawalsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Withdrawals) private readonly service: Withdrawals, @Inject(Limiter) private readonly limiter: Limiter) {}

  @Get('options') @UserOnly()
  async options(@Me() me: UserCtx) {
    const s = await moneySettings(this.db);
    return {
      enabled: s.withdrawals_enabled, earningsPerUsd: s.earnings_per_usd, paisaPerUsd: s.paisa_per_usd, minimumEarnings: s.min_withdrawal_earnings, officialHours: s.official_withdrawal_hours,
      /** What a seller gives for PKR 1,000 when somebody takes coins; null while that is closed. */
      coinsPer1000Pkr: s.seller_trading_enabled ? s.seller_coins_per_1000_pkr : null,
      sellers: s.withdrawals_enabled ? await this.db.query(`SELECT seller_code AS code, business_name AS name, contact FROM sellers WHERE status = 'approved' AND can_pay_withdrawals AND user_id <> $1 ORDER BY business_name LIMIT 200`, [me.id]) : [],
    };
  }

  @Get() @UserOnly()
  list(@Me() me: UserCtx) { return this.db.query(`${MINE} ORDER BY w.created_at DESC LIMIT 50`, [me.id]); }
  @Get(':id') @UserOnly()
  async one(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    const w = await this.db.one(`${MINE} AND w.id = $2`, [me.id, id]);
    if (!w) throw notFound('Withdrawal');
    return w;
  }

  /** Sets the earnings aside at once. Only Eligible Earnings can be withdrawn, never Purchased Coins. */
  @Post() @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: requestBody }) b: z.output<typeof requestBody>) {
    await this.limiter.hit(`withdraw:${me.id}`, 20, 3600);
    const { id } = await explained(this.db.tx((tx) => once(tx, me.id, b.requestId, 'withdrawal', async () => {
      const s = await moneySettings(tx);
      if (!s.withdrawals_enabled) throw conflict('withdrawals_off', 'Withdrawals are not open yet.');
      if (b.earnings < s.min_withdrawal_earnings) throw bad('below_minimum', `The smallest withdrawal is ${s.min_withdrawal_earnings.toLocaleString('en')} earnings.`);
      // Whole cents only, so nothing is lost to rounding.
      if ((b.earnings * 100) % s.earnings_per_usd !== 0) throw bad('not_whole_cents', `Use a multiple of ${(s.earnings_per_usd / 100).toLocaleString('en')} earnings.`);
      const cents = (b.earnings * 100) / s.earnings_per_usd;
      const promised = (cents * s.paisa_per_usd) / 100, inCoins = b.payoutMethod === 'coins', coins = inCoins ? Math.floor((promised * s.seller_coins_per_1000_pkr) / 100_000) : null;
      if (inCoins && !s.seller_trading_enabled) throw conflict('trading_off', 'Coin sellers are not open yet.');
      let sellerId: string | null = null;
      if (b.channel === 'seller') {
        sellerId = (await tx.one(`SELECT user_id FROM sellers WHERE seller_code = $1 AND status = 'approved' AND can_pay_withdrawals FOR SHARE`, [b.sellerCode]))?.user_id ?? null;
        if (!sellerId) throw notFound('Seller');
        if (sellerId === me.id) throw bad('own_seller', 'You cannot pay out your own withdrawal.');
      }
      await lockUser(tx, me.id);
      if (await tx.one('SELECT 1 FROM withdrawals WHERE user_id = $1 AND status = ANY($2)', [me.id, OPEN])) throw conflict('withdrawal_open', 'You already have an open withdrawal.');
      const recent = (await tx.one(`SELECT coalesce(sum(usd_cents), 0) AS n FROM withdrawals WHERE user_id = $1 AND status = 'completed' AND created_at > now() - interval '24 hours'`, [me.id]))!.n;
      const id = randomUUID();
      const reserve = await post(tx, {
        type: 'withdrawal_reserve', reference: `withdrawal:${id}:reserve`, detail: { withdrawalId: id },
        entries: [{ user: me.id, account: 'eligible_earnings', amount: -b.earnings }, { user: me.id, account: 'reserved_withdrawal', amount: b.earnings }],
      });
      await tx.query(
        `INSERT INTO withdrawals (id, user_id, channel, seller_id, earnings, earnings_per_usd, usd_cents, payout_method, payout_account, payout_name, reserve_transaction_id, large, due_at, paisa_per_usd, payout_paisa, payout_coins)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now() + make_interval(hours => $13), $14, $15, $16)`,
        [id, me.id, b.channel, sellerId, b.earnings, s.earnings_per_usd, cents, b.payoutMethod, ...(inCoins ? [String((await tx.one('SELECT public_id AS id FROM users WHERE id = $1', [me.id]))!.id), 'Mehfil wallet'] : [b.payoutAccount, b.payoutName]), reserve,
          recent + cents >= s.withdrawal_dual_approval_cents, sellerId ? SELLER_HOURS : s.official_withdrawal_hours, s.paisa_per_usd, promised, coins]);
      await this.service.event(tx, id, null, 'pending', { user: me.id });
      if (sellerId) await this.service.tellSeller(tx, sellerId, id);
      return { id };
    })));
    return this.one(me, id);
  }

  /** Possible until it is approved or a seller accepts it. The earnings come back at once. */
  @Post(':id/cancel') @UserOnly() @HttpCode(200)
  async cancel(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    await this.db.tx(async (tx) => {
      const w = await this.service.lock(tx, id);
      if (w.user_id !== me.id) throw notFound('Withdrawal');
      if (!['pending', 'under_review'].includes(w.status)) throw conflict('too_late', 'This withdrawal can no longer be cancelled.');
      await this.service.restore(tx, w, 'cancelled', { user: me.id }, 'Cancelled by the user');
    });
    return this.one(me, id);
  }

  /** "I received the money" for a seller payout. If it did not arrive, open a seller complaint instead. */
  @Post(':id/confirm') @UserOnly() @HttpCode(200)
  async confirm(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    await this.db.tx(async (tx) => {
      const w = await this.service.lock(tx, id);
      if (w.user_id !== me.id) throw notFound('Withdrawal');
      if (w.channel !== 'seller' || w.status !== 'processing' || !w.paid_at) throw conflict('not_paid', 'The seller has not marked this as paid.');
      await this.service.complete(tx, w, { user: me.id }, { reference: w.payment_reference, paisa: w.paid_paisa, proof: w.proof_file_id }, 'The user confirmed the money arrived');
    });
    return this.one(me, id);
  }
}

const listQuery = z.object({ status: z.enum(['open', 'pending', 'under_review', 'approved', 'processing', 'completed', 'rejected', 'cancelled']).optional(), channel: z.enum(['official', 'seller']).optional(), q: search, ...period, ...page });
type ListQuery = z.output<typeof listQuery>;
const actionBody = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['review', 'approve', 'process']), note: z.string().trim().max(500).optional() }),
  z.object({ action: z.literal('reject'), reason }),
  /** For the official channel all payment fields are needed. For a seller payout the seller's own confirmation is used. */
  z.object({ action: z.literal('complete'), paymentReference: paymentReference.optional(), paidPaisa: paisa.optional(), proofFileId: uuid.optional(), note: z.string().trim().min(3).max(500) }),
]);
const FROM: Record<string, string[]> = { review: ['pending'], approve: ['pending', 'under_review'], process: ['approved'], complete: ['processing'], reject: OPEN };

@ApiTags('Admin: withdrawals')
@Controller('v1/admin/withdrawals')
export class AdminWithdrawalsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Withdrawals) private readonly service: Withdrawals) {}

  private find(s: ListQuery, limit: number, offset: number) {
    return this.db.query(
      `SELECT w.id, w.user_id AS "userId", u.public_id AS "userPublicId", u.username, w.channel, s.seller_code AS "sellerCode", w.earnings, w.usd_cents AS "usdCents", w.payout_paisa AS "payoutPaisa", w.payout_coins AS "payoutCoins", w.payout_method AS "payoutMethod", w.payout_account AS "payoutAccount", w.payout_name AS "payoutName",
         w.status, w.large, w.paid_at AS "paidAt", w.paid_paisa AS "paidPaisa", w.payment_reference AS "paymentReference", w.decision_reason AS "decisionReason", w.created_at AS "createdAt", w.due_at AS "dueAt",
         w.status = ANY($8) AND w.due_at < now() AS overdue, count(*) OVER ()::int AS total
       FROM withdrawals w JOIN users u ON u.id = w.user_id LEFT JOIN sellers s ON s.user_id = w.seller_id
       WHERE ($1::text IS NULL OR w.status = $1 OR ($1 = 'open' AND w.status = ANY($8))) AND ($2::text IS NULL OR w.channel = $2)
         AND ($3 = '' OR u.public_id::text = $3 OR u.username::text ILIKE $4 OR w.id::text = $3 OR w.payout_account = $3 OR w.payment_reference = upper($3) OR s.seller_code = upper($3)) AND ${inPeriod('w.created_at', '$5', '$6')}
       ORDER BY CASE WHEN w.status = ANY($8) THEN w.created_at END ASC NULLS LAST, w.created_at DESC, w.id LIMIT $7 OFFSET $9`,
      [s.status ?? null, s.channel ?? null, s.q, `%${s.q.replace(/[\\%_]/g, '\\$&')}%`, s.from ?? null, s.to ?? null, limit, OPEN, offset]);
  }
  /** Open requests first, oldest first. */
  @Get() @Perm('withdrawals.read')
  async list(@Query({ schema: listQuery }) s: ListQuery) { return paged(await this.find(s, s.limit, (s.page - 1) * s.limit), s.page); }
  @Get('export') @Perm('withdrawals.read')
  async export(@Admin() a: AdminCtx, @Query({ schema: listQuery }) s: ListQuery) {
    const rows = exportable(paged(await this.find(s, EXPORT_LIMIT + 1, 0), 1).rows);
    await audit(this.db, a, 'withdrawal.exported', { type: 'report', id: 'withdrawals' }, { from: s.from, to: s.to, status: s.status, rows: rows.length });
    return rows;
  }

  /** The request, its history, and what helps to judge whether the earnings are genuine. */
  @Get(':id') @Perm('withdrawals.read')
  async detail(@Param('id', { schema: uuid }) id: string) {
    const w = await this.db.one(
      `SELECT w.id, w.user_id AS "userId", u.public_id AS "userPublicId", u.username, w.channel, s.seller_code AS "sellerCode", s.business_name AS "sellerName", w.seller_id AS "sellerId", w.earnings, w.earnings_per_usd AS "earningsPerUsd", w.usd_cents AS "usdCents", w.paisa_per_usd AS "paisaPerUsd", w.payout_paisa AS "payoutPaisa", w.payout_coins AS "payoutCoins",
         w.payout_method AS "payoutMethod", w.payout_account AS "payoutAccount", w.payout_name AS "payoutName", w.status, w.large, a.name AS "approvedBy", w.approved_by AS "approvedById", w.payment_reference AS "paymentReference",
         w.paid_paisa AS "paidPaisa", w.paid_at AS "paidAt", w.proof_file_id AS "proofFileId", w.decision_reason AS "decisionReason", w.due_at AS "dueAt", w.created_at AS "createdAt", w.reserve_transaction_id AS "reserveTransactionId", w.settle_transaction_id AS "settleTransactionId"
       FROM withdrawals w JOIN users u ON u.id = w.user_id LEFT JOIN sellers s ON s.user_id = w.seller_id LEFT JOIN admin_accounts a ON a.id = w.approved_by WHERE w.id = $1`, [id]);
    if (!w) throw notFound('Withdrawal');
    const [events, checks, sources] = await Promise.all([
      this.db.query(`SELECT e.id, e.from_status AS "from", e.to_status AS "to", e.note, e.at, a.name AS "adminName", u.username FROM withdrawal_events e LEFT JOIN admin_accounts a ON a.id = e.admin_id LEFT JOIN users u ON u.id = e.user_id WHERE e.withdrawal_id = $1 ORDER BY e.id`, [id]),
      this.db.one(
        `SELECT u.created_at AS "userSince", u.verified_at IS NOT NULL AS verified, u.status AS "userStatus",
           (SELECT count(*)::int FROM reports r WHERE r.target_user_id = u.id) AS "reportsAgainst",
           (SELECT count(*)::int FROM withdrawals x WHERE x.user_id = u.id AND x.status = 'completed') AS "completedBefore",
           (SELECT count(DISTINCT x.user_id)::int FROM withdrawals x WHERE x.payout_account = $2 AND x.user_id <> u.id) AS "othersWithThisAccount"
         FROM users u WHERE u.id = $1`, [w.userId, w.payoutAccount]),
      // Where this person's earnings came from.
      this.db.query(`SELECT type, sum(amount) AS total, count(*)::int AS entries FROM ledger_lines WHERE user_id = $1 AND kind = 'eligible_earnings' AND type NOT LIKE 'withdrawal%' GROUP BY type ORDER BY 2 DESC`, [w.userId]),
    ]);
    return { ...w, events, checks, sources };
  }

  /**
   * Official channel: review, approve, process, complete. Seller channel: the seller
   * accepts and pays without the office, then the user or an administrator completes; `review` holds the request until
   * it is approved. A large one can be approved after completion, which its settlement needs. Reject is possible until completion.
   */
  @Post(':id/action') @Perm('withdrawals.review', { confirm: true }) @HttpCode(200)
  act(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: actionBody }) b: z.output<typeof actionBody>) {
    return explained(this.db.tx(async (tx) => {
      const w = await this.service.lock(tx, id), by = { admin: a.id };
      if (b.action === 'approve' && w.status === 'completed' && w.channel === 'seller' && w.large && !w.approved_by) {
        await tx.query('UPDATE withdrawals SET approved_by = $2 WHERE id = $1', [id, a.id]);
        await this.service.event(tx, id, 'completed', 'completed', by, b.note ?? 'Approved for settlement');
        await audit(tx, a, 'withdrawal.approved', { type: 'user', id: w.user_id }, { withdrawalId: id, usdCents: w.usd_cents, forSettlement: true }, b.note);
        return { status: 'completed' };
      }
      if (!FROM[b.action].includes(w.status)) throw conflict('wrong_status', `This withdrawal is ${w.status.replace('_', ' ')}.`);
      const log = (action: string, detail: object, why?: string) => audit(tx, a, `withdrawal.${action}`, { type: 'user', id: w.user_id }, { withdrawalId: id, earnings: w.earnings, usdCents: w.usd_cents, ...detail }, why);
      switch (b.action) {
        case 'reject':
          await this.service.restore(tx, w, 'rejected', by, b.reason);
          await log('rejected', { from: w.status }, b.reason);
          return { status: 'rejected' };
        case 'complete': {
          const seller = w.channel === 'seller';
          if (seller && !w.paid_at) throw conflict('not_paid', 'The seller has not reported a payment.');
          const paid = seller ? { reference: w.payment_reference as string, paisa: w.paid_paisa as number, proof: w.proof_file_id as string | null }
            : { reference: b.paymentReference, paisa: b.paidPaisa, proof: b.proofFileId ?? null };
          if (!paid.reference || !paid.paisa) throw bad('payment_required', 'Enter the payment reference and the amount sent.');
          this.service.checkAmount(w, paid.paisa);
          if (!seller) await this.service.checkProof(tx, b.proofFileId, by);
          await this.service.complete(tx, w, by, { reference: paid.reference, paisa: paid.paisa, proof: paid.proof }, b.note);
          await log('completed', { paymentReference: paid.reference, paidPaisa: paid.paisa }, b.note);
          return { status: 'completed' };
        }
        case 'process':
          if (w.channel === 'seller') throw conflict('seller_pays', 'The seller has to accept this one.');
          if (w.large && w.approved_by === a.id) throw forbidden('own_request', 'A different administrator must send a large payment.');
      }
      const to = { review: 'under_review', approve: 'approved', process: 'processing' }[b.action];
      await this.service.move(tx, w, to, by, b.note);
      if (to === 'approved' && w.seller_id) await this.service.tellSeller(tx, w.seller_id, id);
      await log(to, {}, b.note);
      return { status: to };
    }));
  }
}
