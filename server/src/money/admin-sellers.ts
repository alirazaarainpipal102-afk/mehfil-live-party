import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { audit } from '../admin/audit.js';
import { Db } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { once, post } from '../ledger/ledger.js';
import { explained, inPeriod, moneySettings, notify, page, paged, paisa, paymentReference, period, priceAt, reason, requestId, search, uuid } from './shared.js';
import { OWED } from './sellers.js';
import { addStock, type StockPayload } from './stock.js';

const listQuery = z.object({ status: z.enum(['applied', 'approved', 'rejected', 'suspended']).optional(), q: search, ...page });
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/);
const profile = {
  businessName: z.string().trim().min(3).max(60), contact: z.string().trim().min(5).max(100), sellerCode: code.optional(),
  commissionBps: z.number().int().min(0).max(5000), payoutCommissionBps: z.number().int().min(0).max(5000), dailySaleLimit: z.number().int().min(1).max(1e13).nullable(), canPayWithdrawals: z.boolean(),
};
const createBody = z.object({ userPublicId: z.number().int().positive(), reason, ...profile });
const updateBody = z.object({ reason, ...profile, sellerCode: code });
const decisionBody = z.object({ action: z.enum(['approve', 'reject', 'suspend', 'reactivate']), reason });
const stockBody = z.discriminatedUnion('direction', [
  /** paidCoins is what the seller bought; their commission is added on top. */
  z.object({ direction: z.literal('in'), paidCoins: z.number().int().min(1).max(1e12), pricePaisa: paisa, paymentReference, reason, requestId }),
  z.object({ direction: z.literal('out'), coins: z.number().int().min(1).max(1e12), reason, requestId }),
]);
const settleBody = z.object({ expectedCents: z.number().int().positive(), paidPaisa: paisa, paymentReference, note: z.string().trim().min(3).max(500) });
const reportQuery = z.object(period);
const complaintQuery = z.object({ status: z.enum(['open', 'resolved', 'dismissed']).default('open'), ...page });
const complaintDecision = z.object({ outcome: z.enum(['reverse_sale', 'resolve', 'dismiss']), resolution: reason });
const historyQuery = z.object(page);
const DECIDE: Record<string, { from: string[]; to: string }> = {
  approve: { from: ['applied', 'rejected'], to: 'approved' }, reject: { from: ['applied'], to: 'rejected' }, suspend: { from: ['approved'], to: 'suspended' }, reactivate: { from: ['suspended'], to: 'approved' },
};
const NEXT_CODE = `'MS' || nextval('seller_code_seq')`;

@ApiTags('Admin: coin sellers')
@Controller('v1/admin/sellers')
export class AdminSellersController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get() @Perm('sellers.read')
  async list(@Query({ schema: listQuery }) s: z.output<typeof listQuery>) {
    return paged(await this.db.query(
      `SELECT s.user_id AS id, s.seller_code AS code, s.business_name AS "businessName", s.status, u.public_id AS "userPublicId", u.username, s.created_at AS "createdAt",
         coalesce(a.balance, 0) AS inventory, (SELECT count(*)::int FROM seller_complaints c WHERE c.seller_id = s.user_id AND c.status = 'open') AS "openComplaints", count(*) OVER ()::int AS total
       FROM sellers s JOIN users u ON u.id = s.user_id LEFT JOIN accounts a ON a.user_id = s.user_id AND a.kind = 'seller_inventory'
       WHERE ($1::text IS NULL OR s.status = $1) AND ($2 = '' OR u.public_id::text = $2 OR s.seller_code = upper($2) OR u.username::text ILIKE $3 OR s.business_name ILIKE $3)
       ORDER BY s.status = 'applied' DESC, s.created_at DESC, s.user_id LIMIT $4 OFFSET $5`, [s.status ?? null, s.q, `%${s.q.replace(/[\\%_]/g, '\\$&')}%`, s.limit, (s.page - 1) * s.limit]), s.page);
  }

  /** Performance per seller, and whether the inventory in the ledger equals stock received minus stock sold and coins given for withdrawals. */
  @Get('report') @Perm('sellers.read')
  report(@Query({ schema: reportQuery }) q: z.output<typeof reportQuery>) {
    const t = (what: string, where: string) => `coalesce(${what} FILTER (WHERE ${where} AND ${inPeriod('t.created_at', '$1', '$2')}), 0)`;
    return this.db.query(
      `SELECT s.user_id AS id, s.seller_code AS code, s.business_name AS "businessName", s.status, x.*, coalesce(a.balance, 0) AS inventory, coalesce(a.balance, 0) = x."expectedInventory" - w.coins AS reconciled,
         (SELECT count(*)::int FROM seller_complaints c WHERE c.seller_id = s.user_id AND ${inPeriod('c.created_at', '$1', '$2')}) AS complaints,
         w.paid AS "withdrawalsPaid", w.cents AS "withdrawalCents", w.hours AS "averageHours", w.owed AS "owedCents", w.coins AS "coinsPaidOut"
       FROM sellers s LEFT JOIN accounts a ON a.user_id = s.user_id AND a.kind = 'seller_inventory'
       CROSS JOIN LATERAL (SELECT ${t('sum(t.coins)', `t.kind = 'stock_in'`)} AS "stockIn", ${t('sum(t.price_paisa)', `t.kind = 'stock_in'`)} AS "stockPaisa", ${t('sum(t.commission_coins)', `t.kind = 'stock_in'`)} AS "commissionCoins",
           ${t('sum(t.coins)', `t.kind = 'sale' AND t.status <> 'reversed'`)} AS "coinsSold", ${t('sum(t.price_paisa)', `t.kind = 'sale' AND t.status <> 'reversed'`)} AS "salesPaisa",
           (${t('count(*)', `t.kind = 'sale' AND t.status <> 'reversed'`)})::int AS sales, (${t('count(DISTINCT t.buyer_id)', `t.kind = 'sale'`)})::int AS buyers, (${t('count(*)', `t.status = 'reversed'`)})::int AS reversed,
           coalesce(sum(CASE WHEN t.kind = 'stock_in' THEN t.coins WHEN t.kind = 'stock_out' OR t.status <> 'reversed' THEN -t.coins ELSE 0 END), 0) AS "expectedInventory"
         FROM seller_transactions t WHERE t.seller_id = s.user_id) x
       CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE ${inPeriod('w.updated_at', '$1', '$2')})::int AS paid, coalesce(sum(usd_cents) FILTER (WHERE ${inPeriod('w.updated_at', '$1', '$2')}), 0) AS cents,
           round((avg(extract(epoch FROM w.paid_at - w.created_at)) / 3600)::numeric, 1)::float8 AS hours, coalesce(sum(usd_cents + seller_commission_cents) FILTER (WHERE settlement_id IS NULL), 0) AS owed, coalesce(sum(payout_coins), 0) AS coins
         FROM withdrawals w WHERE w.seller_id = s.user_id AND w.status = 'completed') w
       WHERE s.status IN ('approved','suspended') ORDER BY x."coinsSold" DESC, s.business_name LIMIT 1000`, [q.from ?? null, q.to ?? null]);
  }

  @Get('complaints') @Perm('sellers.read')
  async complaints(@Query({ schema: complaintQuery }) q: z.output<typeof complaintQuery>) {
    return paged(await this.db.query(
      `SELECT c.id, c.seller_id AS "sellerId", s.seller_code AS "sellerCode", s.business_name AS "sellerName", c.user_id AS "userId", u.public_id AS "userPublicId", u.username, c.transaction_id AS "transactionId", c.withdrawal_id AS "withdrawalId",
         t.coins, t.price_paisa AS "pricePaisa", t.created_at AS "soldAt", w.usd_cents AS "usdCents", w.status AS "withdrawalStatus", c.description, c.status, c.resolution, a.name AS "decidedBy", c.decided_at AS "decidedAt", c.created_at AS "createdAt", count(*) OVER ()::int AS total
       FROM seller_complaints c JOIN sellers s ON s.user_id = c.seller_id JOIN users u ON u.id = c.user_id LEFT JOIN seller_transactions t ON t.id = c.transaction_id LEFT JOIN withdrawals w ON w.id = c.withdrawal_id LEFT JOIN admin_accounts a ON a.id = c.decided_by
       WHERE c.status = $1 ORDER BY c.created_at, c.id LIMIT $2 OFFSET $3`, [q.status, q.limit, (q.page - 1) * q.limit]), q.page);
  }

  /** Reversing takes the coins back from the buyer to the seller; it fails when they were already spent. */
  @Post('complaints/:id') @Perm('sellers.manage', { confirm: true }) @HttpCode(200)
  decideComplaint(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: complaintDecision }) b: z.output<typeof complaintDecision>) {
    return this.db.tx(async (tx) => {
      const c = await tx.one('SELECT * FROM seller_complaints WHERE id = $1 FOR UPDATE', [id]);
      if (!c) throw notFound('Complaint');
      if (c.status !== 'open') throw conflict('already_decided', 'This complaint is closed.');
      if (b.outcome === 'reverse_sale' && !c.transaction_id) throw bad('no_sale', 'This complaint is not about a sale.');
      let transactionId: string | null = null;
      if (c.transaction_id) {
        const t = (await tx.one('SELECT * FROM seller_transactions WHERE id = $1 FOR UPDATE', [c.transaction_id]))!;
        if (b.outcome === 'reverse_sale') {
          transactionId = await post(tx, {
            type: 'reversal', reference: `seller_sale_reversal:${t.id}`, reverses: t.ledger_transaction_id, adminId: a.id, reason: b.resolution, detail: { complaintId: id },
            entries: [{ user: t.buyer_id, account: 'purchased_coins', amount: -t.coins }, { user: t.seller_id, account: 'seller_inventory', amount: t.coins }],
          });
        }
        await tx.query('UPDATE seller_transactions SET status = $2, reverse_transaction_id = $3 WHERE id = $1', [t.id, transactionId ? 'reversed' : 'completed', transactionId]);
      }
      const status = b.outcome === 'dismiss' ? 'dismissed' : 'resolved';
      await tx.query('UPDATE seller_complaints SET status = $2, resolution = $3, decided_by = $4, decided_at = now() WHERE id = $1', [id, status, b.resolution, a.id]);
      await audit(tx, a, `seller.complaint_${status}`, { type: 'seller', id: c.seller_id }, { complaintId: id, outcome: b.outcome, transactionId, userId: c.user_id }, b.resolution);
      await notify(tx, c.user_id, 'seller', { en: ['Your complaint was reviewed', b.resolution], ur: ['آپ کی شکایت دیکھ لی گئی', b.resolution] }, { complaintId: id });
      return { status, transactionId };
    });
  }

  /** Makes a user a seller without an application. */
  @Post() @Perm('sellers.manage', { confirm: true })
  create(@Admin() a: AdminCtx, @Body({ schema: createBody }) b: z.output<typeof createBody>) {
    return explained(this.db.tx(async (tx) => {
      const u = await tx.one(`SELECT id FROM users WHERE public_id = $1 AND status = 'active'`, [b.userPublicId]);
      if (!u) throw notFound('User');
      const row = await tx.one(
        `INSERT INTO sellers (user_id, seller_code, status, business_name, contact, commission_bps, payout_commission_bps, daily_sale_limit, can_pay_withdrawals, decided_by, decision_reason)
         VALUES ($1, coalesce($2, ${NEXT_CODE}), 'approved', $3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (user_id) DO NOTHING RETURNING user_id AS id, seller_code AS code`,
        [u.id, b.sellerCode ?? null, b.businessName, b.contact, b.commissionBps, b.payoutCommissionBps, b.dailySaleLimit, b.canPayWithdrawals, a.id, b.reason]);
      if (!row) throw conflict('already_seller', 'This user already has a seller record.');
      const { reason: why, ...detail } = b;
      await audit(tx, a, 'seller.created', { type: 'seller', id: u.id }, { ...detail, sellerCode: row.code }, why);
      return row;
    }));
  }

  @Get(':id') @Perm('sellers.read')
  async detail(@Param('id', { schema: uuid }) id: string) {
    const s = await this.db.one(
      `SELECT s.user_id AS id, s.seller_code AS code, s.status, s.business_name AS "businessName", s.contact, s.commission_bps AS "commissionBps", s.payout_commission_bps AS "payoutCommissionBps", s.daily_sale_limit AS "dailySaleLimit",
         s.can_pay_withdrawals AS "canPayWithdrawals", s.decision_reason AS "decisionReason", d.name AS "decidedBy", s.created_at AS "createdAt", u.public_id AS "userPublicId", u.username, p.display_name AS "displayName", u.status AS "userStatus", u.verified_at IS NOT NULL AS verified,
         coalesce((SELECT balance FROM accounts WHERE user_id = s.user_id AND kind = 'seller_inventory'), 0) AS inventory
       FROM sellers s JOIN users u ON u.id = s.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN admin_accounts d ON d.id = s.decided_by WHERE s.user_id = $1`, [id]);
    if (!s) throw notFound('Seller');
    const [totals, owed, settlements, withdrawals] = await Promise.all([
      this.db.one(`SELECT coalesce(sum(coins) FILTER (WHERE kind = 'sale'), 0) AS "coinsSold", count(*) FILTER (WHERE kind = 'sale')::int AS sales, coalesce(sum(price_paisa) FILTER (WHERE kind = 'sale'), 0) AS "salesPaisa",
        coalesce(sum(coins) FILTER (WHERE kind = 'stock_in'), 0) AS "stockIn", coalesce(sum(price_paisa) FILTER (WHERE kind = 'stock_in'), 0) AS "stockPaisa", coalesce(sum(commission_coins), 0) AS "commissionCoins" FROM seller_transactions WHERE seller_id = $1 AND status <> 'reversed'`, [id]),
      this.db.one(OWED, [id]),
      this.db.query(`SELECT x.id, x.withdrawals, x.usd_cents AS "usdCents", x.commission_cents AS "commissionCents", x.paid_paisa AS "paidPaisa", x.payment_reference AS "paymentReference", x.note, a.name AS "adminName", x.created_at AS "createdAt" FROM seller_settlements x JOIN admin_accounts a ON a.id = x.admin_id WHERE x.seller_id = $1 ORDER BY x.created_at DESC LIMIT 50`, [id]),
      this.db.query(`SELECT w.id, u.public_id AS "userPublicId", u.username, w.usd_cents AS "usdCents", w.status, w.paid_at AS "paidAt", w.paid_paisa AS "paidPaisa", w.payment_reference AS "paymentReference", w.settlement_id IS NOT NULL AS settled, w.created_at AS "createdAt" FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.seller_id = $1 ORDER BY w.created_at DESC LIMIT 50`, [id]),
    ]);
    return { ...s, totals, owed, settlements, withdrawals, wholesaleCoinsPer1000Pkr: (await moneySettings(this.db)).wholesale_coins_per_1000_pkr };
  }

  @Get(':id/transactions') @Perm('sellers.read')
  async transactions(@Param('id', { schema: uuid }) id: string, @Query({ schema: historyQuery }) q: z.output<typeof historyQuery>) {
    return paged(await this.db.query(
      `SELECT t.id, t.kind, t.coins, t.commission_coins AS "commissionCoins", t.price_paisa AS "pricePaisa", t.payment_reference AS "paymentReference", t.note, t.status, t.ledger_transaction_id AS "transactionId", a.name AS "adminName", u.public_id AS "buyerPublicId", u.username AS "buyerUsername", t.created_at AS "createdAt", count(*) OVER ()::int AS total
       FROM seller_transactions t LEFT JOIN users u ON u.id = t.buyer_id LEFT JOIN admin_accounts a ON a.id = t.admin_id WHERE t.seller_id = $1 ORDER BY t.created_at DESC, t.id LIMIT $2 OFFSET $3`, [id, q.limit, (q.page - 1) * q.limit]), q.page);
  }

  @Put(':id') @Perm('sellers.manage', { confirm: true }) @HttpCode(204)
  async update(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: updateBody }) b: z.output<typeof updateBody>) {
    await explained(this.db.tx(async (tx) => {
      const before = await tx.one('SELECT seller_code, business_name, contact, commission_bps, payout_commission_bps, daily_sale_limit, can_pay_withdrawals FROM sellers WHERE user_id = $1 FOR UPDATE', [id]);
      if (!before) throw notFound('Seller');
      await tx.query('UPDATE sellers SET seller_code = $2, business_name = $3, contact = $4, commission_bps = $5, payout_commission_bps = $6, daily_sale_limit = $7, can_pay_withdrawals = $8 WHERE user_id = $1',
        [id, b.sellerCode, b.businessName, b.contact, b.commissionBps, b.payoutCommissionBps, b.dailySaleLimit, b.canPayWithdrawals]);
      const { reason: why, ...after } = b;
      await audit(tx, a, 'seller.changed', { type: 'seller', id }, { before, after }, why);
    }));
  }

  /** A suspended seller keeps their inventory but cannot sell or pay out. */
  @Post(':id/decision') @Perm('sellers.manage', { confirm: true }) @HttpCode(200)
  decide(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: decisionBody }) b: z.output<typeof decisionBody>) {
    return this.db.tx(async (tx) => {
      const s = await tx.one('SELECT s.status, u.status AS user_status FROM sellers s JOIN users u ON u.id = s.user_id WHERE s.user_id = $1 FOR UPDATE OF s', [id]);
      if (!s) throw notFound('Seller');
      const { from, to } = DECIDE[b.action];
      if (!from.includes(s.status)) throw conflict('wrong_status', `This seller is ${s.status}.`);
      if (to === 'approved' && s.user_status !== 'active') throw conflict('user_not_active', 'This user account is not active.');
      await tx.query(`UPDATE sellers SET status = $2, decided_by = $3, decision_reason = $4, seller_code = CASE WHEN $2 = 'approved' THEN coalesce(seller_code, ${NEXT_CODE}) ELSE seller_code END WHERE user_id = $1`, [id, to, a.id, b.reason]);
      await audit(tx, a, `seller.${to}`, { type: 'seller', id }, { from: s.status }, b.reason);
      await notify(tx, id, 'seller', to === 'approved' ? { en: ['Seller account active', 'You can now use the seller dashboard.'], ur: ['سیلر اکاؤنٹ فعال', 'اب آپ سیلر ڈیش بورڈ استعمال کر سکتے ہیں۔'] }
        : { en: [to === 'rejected' ? 'Seller application rejected' : 'Seller account suspended', b.reason], ur: [to === 'rejected' ? 'سیلر درخواست مسترد' : 'سیلر اکاؤنٹ معطل', b.reason] });
      return { status: to };
    });
  }

  /**
   * Stock is new coins, so it follows the same rule as balance adjustments: when one administrator's stock in
   * 24 hours reaches the dual-approval threshold, a second administrator must approve it under Approvals.
   */
  @Post(':id/stock') @Perm('sellers.manage', { confirm: true }) @HttpCode(200)
  stock(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: stockBody }) b: z.output<typeof stockBody>) {
    return explained(this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'seller_stock', async () => {
      await tx.query('SELECT 1 FROM admin_accounts WHERE id = $1 FOR UPDATE', [a.id]);
      const s = await tx.one('SELECT status, commission_bps FROM sellers WHERE user_id = $1 FOR UPDATE', [id]);
      if (!s) throw notFound('Seller');
      const reference = `seller_stock:${a.id}:${b.requestId}`;
      if (b.direction === 'out') {
        const transactionId = await post(tx, { type: 'seller_stock', reference, adminId: a.id, reason: b.reason, entries: [{ user: id, account: 'seller_inventory', amount: -b.coins }, { account: 'sys_coins_issued', amount: b.coins }] });
        await tx.query(`INSERT INTO seller_transactions (seller_id, kind, coins, note, admin_id, ledger_transaction_id) VALUES ($1,'stock_out',$2,$3,$4,$5)`, [id, b.coins, b.reason, a.id, transactionId]);
        await audit(tx, a, 'seller.stock_removed', { type: 'seller', id }, { coins: b.coins, transactionId }, b.reason);
        return { status: 'posted' as const, transactionId };
      }
      if (s.status !== 'approved') throw conflict('seller_not_active', 'This seller is not active.');
      const settings = await moneySettings(tx);
      if (b.pricePaisa * 2 < priceAt(b.paidCoins, settings.wholesale_coins_per_1000_pkr)) throw bad('price_too_low', 'This is less than half of the wholesale price. Check the amount.');
      const commissionCoins = Math.floor((b.paidCoins * s.commission_bps) / 10_000);
      const p: StockPayload = { userId: id, account: 'seller_inventory', amount: b.paidCoins + commissionCoins, referenceTransaction: b.paymentReference, paidCoins: b.paidCoins, commissionCoins, pricePaisa: b.pricePaisa, reason: b.reason };
      const recent = (await tx.one(`SELECT coalesce(sum(coins), 0) AS n FROM seller_transactions WHERE admin_id = $1 AND kind = 'stock_in' AND approval_id IS NULL AND created_at > now() - interval '24 hours'`, [a.id]))!.n;
      if (recent + p.amount >= settings.dual_approval_threshold) {
        const r = (await tx.one(`INSERT INTO approval_requests (action, payload, reason, requested_by) VALUES ('seller_stock', $1, $2, $3) RETURNING id`, [p, b.reason, a.id]))!;
        await audit(tx, a, 'seller.stock_requested', { type: 'seller', id }, { ...p, approvalId: r.id }, b.reason);
        return { status: 'needs_approval' as const, approvalId: r.id as string };
      }
      const transactionId = await addStock(tx, p, reference, a.id);
      await audit(tx, a, 'seller.stock_added', { type: 'seller', id }, { ...p, transactionId }, b.reason);
      return { status: 'posted' as const, transactionId };
    })));
  }

  /** Records that the platform paid the seller back for every completed, unpaid withdrawal. */
  @Post(':id/settlements') @Perm('withdrawals.review', { confirm: true })
  settle(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: settleBody }) b: z.output<typeof settleBody>) {
    return explained(this.db.tx(async (tx) => {
      if (!await tx.one('SELECT 1 FROM sellers WHERE user_id = $1 FOR UPDATE', [id])) throw notFound('Seller');
      const rows = await tx.query(`SELECT id, usd_cents, seller_commission_cents, large, approved_by FROM withdrawals WHERE seller_id = $1 AND status = 'completed' AND settlement_id IS NULL ORDER BY id FOR UPDATE`, [id]);
      const usd = rows.reduce((t, r) => t + r.usd_cents, 0), commission = rows.reduce((t, r) => t + r.seller_commission_cents, 0);
      if (!rows.length) throw conflict('nothing_owed', 'Nothing is owed to this seller.');
      if (usd + commission !== b.expectedCents) throw conflict('amount_changed', 'The amount owed has changed. Reload the page and check again.');
      // The seller paid without waiting for the office, so two administrators look at a large one before the office pays.
      if (rows.some((r) => r.large && !r.approved_by)) throw conflict('needs_approval', 'This settlement has a large withdrawal. Another administrator must open it and approve it first.');
      if (rows.some((r) => r.large && r.approved_by === a.id)) throw forbidden('own_request', 'You approved a large withdrawal in this settlement, so a different administrator must pay it.');
      const x = (await tx.one('INSERT INTO seller_settlements (seller_id, withdrawals, usd_cents, commission_cents, paid_paisa, payment_reference, note, admin_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [id, rows.length, usd, commission, b.paidPaisa, b.paymentReference, b.note, a.id]))!;
      await tx.query('UPDATE withdrawals SET settlement_id = $2 WHERE id = ANY($1)', [rows.map((r) => r.id), x.id]);
      await audit(tx, a, 'seller.settled', { type: 'seller', id }, { settlementId: x.id, withdrawals: rows.length, usdCents: usd, commissionCents: commission, paidPaisa: b.paidPaisa, paymentReference: b.paymentReference }, b.note);
      await notify(tx, id, 'seller', { en: ['Settlement paid', `Payment reference: ${b.paymentReference}`], ur: ['حساب ادا کر دیا گیا', `ادائیگی کا حوالہ: ${b.paymentReference}`] }, { settlementId: x.id });
      return { id: x.id as string, withdrawals: rows.length, usdCents: usd, commissionCents: commission };
    }));
  }
}
