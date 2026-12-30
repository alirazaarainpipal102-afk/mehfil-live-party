import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BLOCKED, Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { once, post } from '../ledger/ledger.js';
import { explained, lockUser, moneySettings, notify, page, paged, paisa, paymentReference, reason, requestId, TODAY, uuid } from './shared.js';
import { Withdrawals } from './withdrawals.js';

const n = (v: number) => v.toLocaleString('en');
const applyBody = z.object({ businessName: z.string().trim().min(3).max(60), contact: z.string().trim().min(5).max(100) });
const publicId = z.coerce.number().int().positive();
const saleBody = z.object({ buyerPublicId: z.number().int().positive(), coins: z.number().int().min(1).max(1e11), pricePaisa: z.number().int().min(0).max(1e12), requestId });
const pageQuery = z.object(page);
const paidBody = z.object({ paymentReference, paidPaisa: paisa, proofFileId: uuid.optional() });
const complaintBody = z.object({
  sellerCode: z.string().trim().toUpperCase().max(20).optional(), transactionId: uuid.optional(), withdrawalId: uuid.optional(), description: z.string().trim().min(5).max(1000),
}).refine((b) => [b.sellerCode, b.transactionId, b.withdrawalId].filter(Boolean).length === 1, 'name one seller, purchase or withdrawal');

/** What the platform owes a seller for withdrawals they paid out; in PKR at the rate each customer was promised. */
export const OWED = `SELECT count(*)::int AS withdrawals, coalesce(sum(usd_cents), 0) AS "usdCents", coalesce(sum(seller_commission_cents), 0) AS "commissionCents",
  coalesce(sum((usd_cents + seller_commission_cents) * paisa_per_usd / 100), 0) AS "payoutPaisa" FROM withdrawals WHERE seller_id = $1 AND status = 'completed' AND settlement_id IS NULL`;

@ApiTags('Coin seller dashboard') @ApiBearerAuth()
@Controller('v1/seller')
export class SellerController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Withdrawals) private readonly withdrawals: Withdrawals, @Inject(Limiter) private readonly limiter: Limiter) {}

  private async active(sql: Sql, me: UserCtx, lock = '') {
    const s = await sql.one(`SELECT * FROM sellers WHERE user_id = $1 ${lock}`, [me.id]);
    if (s?.status !== 'approved') throw forbidden('not_a_seller', 'Your seller account is not active.');
    return s;
  }

  /** `seller` is null when this person never applied. `coinsPer1000Pkr` is the advised selling rate. */
  @Get() @UserOnly()
  async overview(@Me() me: UserCtx) {
    const [seller, stats, owed, settings] = await Promise.all([
      this.db.one(`SELECT seller_code AS code, status, business_name AS "businessName", contact, commission_bps AS "commissionBps", payout_commission_bps AS "payoutCommissionBps", daily_sale_limit AS "dailySaleLimit",
        can_pay_withdrawals AS "canPayWithdrawals", CASE WHEN status IN ('rejected','suspended') THEN decision_reason END AS "decisionReason", created_at AS "createdAt" FROM sellers WHERE user_id = $1`, [me.id]),
      this.db.one(`SELECT coalesce((SELECT balance FROM accounts WHERE user_id = $1 AND kind = 'seller_inventory'), 0) AS inventory,
        coalesce(sum(coins) FILTER (WHERE created_at >= ${TODAY}), 0) AS "soldToday", coalesce(sum(coins), 0) AS "soldTotal", count(*)::int AS sales, coalesce(sum(price_paisa), 0) AS "salesPaisa",
        (SELECT count(*)::int FROM withdrawals WHERE seller_id = $1 AND status IN ('pending','approved','processing')) AS "openWithdrawals"
        FROM seller_transactions WHERE seller_id = $1 AND kind = 'sale' AND status <> 'reversed'`, [me.id]),
      this.db.one(OWED, [me.id]), moneySettings(this.db),
    ]);
    return { seller: seller ?? null, tradingEnabled: settings.seller_trading_enabled, coinsPer1000Pkr: settings.seller_coins_per_1000_pkr, stats, owed };
  }

  /** After a rejection the same person may apply again. */
  @Post('apply') @UserOnly() @HttpCode(200)
  async apply(@Me() me: UserCtx, @Body({ schema: applyBody }) b: z.output<typeof applyBody>) {
    await this.limiter.hit(`seller-apply:${me.id}`, 5, 86400);
    const row = await this.db.one(
      `INSERT INTO sellers (user_id, business_name, contact) VALUES ($1,$2,$3)
       ON CONFLICT (user_id) DO UPDATE SET status = 'applied', business_name = $2, contact = $3, decision_reason = NULL, decided_by = NULL WHERE sellers.status IN ('applied','rejected') RETURNING status`, [me.id, b.businessName, b.contact]);
    if (!row) throw conflict('already_decided', 'You already have a seller account.');
    return row;
  }

  /** Shows who will receive the coins before a sale. */
  @Get('buyers/:publicId') @UserOnly()
  async buyer(@Me() me: UserCtx, @Param('publicId', { schema: publicId }) id: number) {
    await this.active(this.db, me);
    await this.limiter.hit(`buyer-lookup:${me.id}`, 60, 60);
    const u = await this.db.one(`SELECT u.public_id AS "publicId", u.username, p.display_name AS "displayName" FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.public_id = $1 AND NOT ${BLOCKED} AND u.id <> $2`, [id, me.id]);
    if (!u) throw notFound('User');
    return u;
  }

  /** Moves coins from the seller's inventory to the buyer. Take the customer's money first: a sale cannot be undone by the seller. */
  @Post('sales') @UserOnly() @HttpCode(200)
  sell(@Me() me: UserCtx, @Body({ schema: saleBody }) b: z.output<typeof saleBody>) {
    return this.db.tx((tx) => once(tx, me.id, b.requestId, 'seller_sale', async () => {
      if (!(await moneySettings(tx)).seller_trading_enabled) throw conflict('trading_off', 'Coin seller sales are not open yet.');
      const s = await this.active(tx, me, 'FOR UPDATE');
      const buyer = await tx.one(`SELECT u.id FROM users u WHERE u.public_id = $1 AND NOT ${BLOCKED} AND u.id <> $2`, [b.buyerPublicId, me.id]);
      if (!buyer) throw notFound('User');
      if (s.daily_sale_limit) {
        const today = (await tx.one(`SELECT coalesce(sum(coins), 0) AS n FROM seller_transactions WHERE seller_id = $1 AND kind = 'sale' AND status <> 'reversed' AND created_at >= ${TODAY}`, [me.id]))!.n;
        if (today + b.coins > s.daily_sale_limit) throw conflict('daily_limit', `Your daily limit leaves ${n(Math.max(0, s.daily_sale_limit - today))} coins today.`);
      }
      const ledger = await post(tx, {
        type: 'seller_sale', reference: `seller_sale:${me.id}:${b.requestId}`, detail: { sellerCode: s.seller_code, pricePaisa: b.pricePaisa },
        entries: [{ user: me.id, account: 'seller_inventory', amount: -b.coins }, { user: buyer.id, account: 'purchased_coins', amount: b.coins }],
      });
      const t = (await tx.one(`INSERT INTO seller_transactions (seller_id, buyer_id, kind, coins, price_paisa, ledger_transaction_id) VALUES ($1,$2,'sale',$3,$4,$5) RETURNING id`, [me.id, buyer.id, b.coins, b.pricePaisa, ledger]))!;
      await notify(tx, buyer.id, 'recharge', { en: ['Coins received', `${n(b.coins)} coins from seller ${s.seller_code}.`], ur: ['کوائنز موصول ہوئے', `سیلر ${s.seller_code} کی طرف سے ${n(b.coins)} کوائنز۔`] }, { sellerTransactionId: t.id });
      return { id: t.id as string, transactionId: ledger };
    }));
  }

  /** Stock and sales, newest first. */
  @Get('transactions') @UserOnly()
  async transactions(@Me() me: UserCtx, @Query({ schema: pageQuery }) q: z.output<typeof pageQuery>) {
    return paged(await this.db.query(
      `SELECT t.id, t.kind, t.coins, t.commission_coins AS "commissionCoins", t.price_paisa AS "pricePaisa", t.status, t.created_at AS "createdAt", u.public_id AS "buyerPublicId", u.username AS "buyerUsername", count(*) OVER ()::int AS total
       FROM seller_transactions t LEFT JOIN users u ON u.id = t.buyer_id WHERE t.seller_id = $1 ORDER BY t.created_at DESC, t.id LIMIT $2 OFFSET $3`, [me.id, q.limit, (q.page - 1) * q.limit]), q.page);
  }

  /** Requests to pay out. The seller accepts without the office, unless the office holds the request. The customer's account is shown only after the seller accepts, and hidden again when finished. */
  @Get('withdrawals') @UserOnly()
  payouts(@Me() me: UserCtx) {
    return this.db.query(
      `SELECT w.id, u.public_id AS "userPublicId", u.username, w.usd_cents AS "usdCents", w.payout_paisa AS "payoutPaisa", w.payout_coins AS "payoutCoins", w.payout_method AS "payoutMethod", CASE WHEN w.status = 'processing' THEN w.payout_account END AS "payoutAccount", CASE WHEN w.status = 'processing' THEN w.payout_name END AS "payoutName",
         w.status, w.status = 'under_review' AS "waitingForOffice", w.status IN ('pending','approved') AS "canAccept", w.paid_at AS "paidAt", w.paid_paisa AS "paidPaisa", w.payment_reference AS "paymentReference",
         w.seller_commission_cents AS "commissionCents", w.settlement_id IS NOT NULL AS settled, w.decision_reason AS "decisionReason", w.created_at AS "createdAt"
       FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.seller_id = $1 ORDER BY w.created_at DESC LIMIT 100`, [me.id]);
  }
  private async payout(tx: Sql, me: UserCtx, id: string) {
    await this.active(tx, me, 'FOR SHARE');
    const w = await this.withdrawals.lock(tx, id);
    if (w.seller_id !== me.id) throw notFound('Withdrawal');
    return w;
  }
  /** Money: the seller now sends it. Coins: they leave the seller's stock at once and the withdrawal is finished. */
  @Post('withdrawals/:id/accept') @UserOnly() @HttpCode(200)
  accept(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    return this.db.tx(async (tx) => {
      const w = await this.payout(tx, me, id);
      if (w.status === 'under_review') throw conflict('needs_approval', 'The office is checking this request first.');
      if (!['pending', 'approved'].includes(w.status)) throw conflict('wrong_status', 'This request can no longer be accepted.');
      if (w.payout_coins !== null) {
        if (!(await moneySettings(tx)).seller_trading_enabled) throw conflict('trading_off', 'Coin seller sales are not open yet.');
        // The seller's own coins, not an exchange by the platform: the diamonds are settled in PKR like any other payout.
        await post(tx, {
          type: 'seller_sale', reference: `withdrawal:${id}:coins`, detail: { withdrawalId: id },
          entries: [{ user: me.id, account: 'seller_inventory', amount: -w.payout_coins }, { user: w.user_id, account: 'purchased_coins', amount: w.payout_coins }],
        });
        await this.withdrawals.complete(tx, w, { user: me.id }, { reference: `COINS${id.replaceAll('-', '').toUpperCase()}`, paisa: w.payout_paisa, proof: null }, 'The seller sent coins');
        return { status: 'completed' };
      }
      await this.withdrawals.move(tx, w, 'processing', { user: me.id }, 'Accepted by the seller');
      await notify(tx, w.user_id, 'withdrawal', { en: ['Seller accepted', 'The seller will send your money.'], ur: ['سیلر نے قبول کر لیا', 'سیلر آپ کو رقم بھیجے گا۔'] }, { withdrawalId: id });
      return { status: 'processing' };
    });
  }
  /** Possible until the seller has reported a payment. */
  @Post('withdrawals/:id/decline') @UserOnly() @HttpCode(200)
  decline(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: z.object({ reason }) }) b: { reason: string }) {
    return this.db.tx(async (tx) => {
      const w = await this.payout(tx, me, id);
      if (!['pending', 'under_review', 'approved', 'processing'].includes(w.status) || w.paid_at) throw conflict('wrong_status', 'This request can no longer be declined.');
      await this.withdrawals.restore(tx, w, 'rejected', { user: me.id }, b.reason);
      return { status: 'rejected' };
    });
  }
  /** "I have paid." The customer or an administrator then confirms; until that moment nothing is owed to the seller. */
  @Post('withdrawals/:id/paid') @UserOnly() @HttpCode(200)
  paid(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: paidBody }) b: z.output<typeof paidBody>) {
    return explained(this.db.tx(async (tx) => {
      const w = await this.payout(tx, me, id);
      if (w.status !== 'processing') throw conflict('wrong_status', 'Accept the request first.');
      if (w.paid_at) throw conflict('already_paid', 'You already reported this payment.');
      this.withdrawals.checkAmount(w, b.paidPaisa);
      await this.withdrawals.checkProof(tx, b.proofFileId, { user: me.id });
      await tx.query('UPDATE withdrawals SET paid_at = now(), payment_reference = $2, paid_paisa = $3, proof_file_id = $4 WHERE id = $1', [id, b.paymentReference, b.paidPaisa, b.proofFileId ?? null]);
      await this.withdrawals.event(tx, id, 'processing', 'processing', { user: me.id }, `Seller reports payment ${b.paymentReference}`);
      await notify(tx, w.user_id, 'withdrawal', { en: ['Did your money arrive?', `The seller sent it with reference ${b.paymentReference}. Please confirm.`], ur: ['کیا رقم مل گئی؟', `سیلر نے رقم بھیج دی ہے، حوالہ ${b.paymentReference}۔ براہ کرم تصدیق کریں۔`] }, { withdrawalId: id });
      return { status: 'processing', paid: true };
    }));
  }

  @Get('settlements') @UserOnly()
  settlements(@Me() me: UserCtx) {
    return this.db.query(`SELECT id, withdrawals, usd_cents AS "usdCents", commission_cents AS "commissionCents", paid_paisa AS "paidPaisa", payment_reference AS "paymentReference", created_at AS "createdAt" FROM seller_settlements WHERE seller_id = $1 ORDER BY created_at DESC LIMIT 100`, [me.id]);
  }
}

@ApiTags('Buying from coin sellers') @ApiBearerAuth()
@Controller('v1/coin-sellers')
export class CoinSellersController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** Approved sellers only. Empty while seller trading is off. */
  @Get() @UserOnly()
  async list() {
    if (!(await moneySettings(this.db)).seller_trading_enabled) return [];
    return this.db.query(`SELECT s.seller_code AS code, s.business_name AS name, s.contact, p.photo_url AS "photoUrl", u.verified_at IS NOT NULL AS verified FROM sellers s JOIN users u ON u.id = s.user_id JOIN profiles p ON p.user_id = u.id WHERE s.status = 'approved' AND NOT ${BLOCKED} ORDER BY s.business_name LIMIT 200`);
  }
  @Get('purchases') @UserOnly()
  purchases(@Me() me: UserCtx) {
    return this.db.query(`SELECT t.id, s.seller_code AS "sellerCode", s.business_name AS "sellerName", t.coins, t.price_paisa AS "pricePaisa", t.status, t.created_at AS "createdAt" FROM seller_transactions t JOIN sellers s ON s.user_id = t.seller_id WHERE t.buyer_id = $1 ORDER BY t.created_at DESC LIMIT 50`, [me.id]);
  }
  @Get('complaints') @UserOnly()
  complaints(@Me() me: UserCtx) {
    return this.db.query(`SELECT c.id, s.seller_code AS "sellerCode", c.transaction_id AS "transactionId", c.withdrawal_id AS "withdrawalId", c.description, c.status, c.resolution, c.created_at AS "createdAt", c.decided_at AS "decidedAt" FROM seller_complaints c JOIN sellers s ON s.user_id = c.seller_id WHERE c.user_id = $1 ORDER BY c.created_at DESC LIMIT 50`, [me.id]);
  }
  /** About a purchase, a seller withdrawal, or a seller in general (for example: paid, but no coins came). */
  @Post('complaints') @UserOnly()
  async complain(@Me() me: UserCtx, @Body({ schema: complaintBody }) b: z.output<typeof complaintBody>) {
    await this.limiter.hit(`complaint:${me.id}`, 10, 86400);
    return explained(this.db.tx(async (tx) => {
      await lockUser(tx, me.id);
      let sellerId: string | undefined;
      if (b.transactionId) {
        const t = await tx.one(`SELECT seller_id, status FROM seller_transactions WHERE id = $1 AND buyer_id = $2 FOR UPDATE`, [b.transactionId, me.id]);
        if (t?.status === 'reversed') throw conflict('already_reversed', 'This sale was already reversed.');
        sellerId = t?.seller_id;
        if (t) await tx.query(`UPDATE seller_transactions SET status = 'disputed' WHERE id = $1`, [b.transactionId]);
      } else if (b.withdrawalId) sellerId = (await tx.one(`SELECT seller_id FROM withdrawals WHERE id = $1 AND user_id = $2 AND channel = 'seller'`, [b.withdrawalId, me.id]))?.seller_id;
      else sellerId = (await tx.one(`SELECT user_id FROM sellers WHERE seller_code = $1 AND user_id <> $2`, [b.sellerCode, me.id]))?.user_id;
      if (!sellerId) throw notFound(b.sellerCode ? 'Seller' : 'Record');
      return tx.one('INSERT INTO seller_complaints (seller_id, user_id, transaction_id, withdrawal_id, description) VALUES ($1,$2,$3,$4,$5) RETURNING id, status', [sellerId, me.id, b.transactionId ?? null, b.withdrawalId ?? null, b.description]);
    }));
  }
}
