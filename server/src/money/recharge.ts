import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Me, Perm, UserOnly, type AdminCtx, type UserCtx } from '../common/access.js';
import { audit } from '../admin/audit.js';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { once, post } from '../ledger/ledger.js';
import { PlayPurchases, PlayStore } from './play.js';
import { EXPORT_LIMIT, explained, exportable, inPeriod, lockUser, moneySettings, notify, page, paged, paisa, paymentReference, period, priceAt, reason, requestId, search, uuid } from './shared.js';

const n = (v: number) => v.toLocaleString('en');
const ON_SALE = `active AND (available_from IS NULL OR available_from <= now()) AND (available_until IS NULL OR available_until > now())`;
const PACKAGE = `id, name, coins, bonus_coins AS "bonusCoins", price_paisa AS "pricePaisa", play_product_id AS "playProductId", active, available_from AS "availableFrom", available_until AS "availableUntil", sort_order AS "sortOrder"`;
/** Methods that a person can check by hand. Others need a real integration first. */
const MANUAL = ['jazzcash', 'easypaisa', 'bank_transfer'];

const orderBody = z.object({ packageId: uuid, requestId });
const paymentBody = z.object({ method: z.enum(MANUAL), reference: paymentReference, receiptFileId: uuid.optional() });
const MINE = `SELECT o.id, o.coins, o.bonus_coins AS "bonusCoins", o.price_paisa AS "pricePaisa", o.status, o.created_at AS "createdAt", o.expires_at AS "expiresAt", o.ledger_transaction_id AS "transactionId",
    p.method, p.provider_reference AS reference, CASE WHEN o.status = 'rejected' THEN p.review_note END AS "rejectionReason"
  FROM recharge_orders o LEFT JOIN LATERAL (SELECT * FROM payments WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1) p ON true WHERE o.user_id = $1`;

@ApiTags('Recharge') @ApiBearerAuth()
@Controller('v1/recharge')
export class RechargeController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Limiter) private readonly limiter: Limiter, @Inject(PlayPurchases) private readonly play: PlayPurchases) {}

  /** Packages on sale and where to send the money. `play`: for the Play Store version of the app, which must sell coins only through Google Play. */
  @Get('options') @UserOnly()
  async options(@Me() me: UserCtx) {
    const { payments_enabled: enabled } = await moneySettings(this.db);
    if (!enabled) return { enabled, packages: [], methods: [], play: null };
    const [packages, methods, play] = await Promise.all([
      this.db.query(`SELECT ${PACKAGE} FROM recharge_packages WHERE ${ON_SALE} ORDER BY sort_order, price_paisa`),
      this.db.query('SELECT key, name, instructions FROM payment_methods WHERE enabled AND key = ANY($1) ORDER BY name', [MANUAL]),
      this.play.shelf(me.id),
    ]);
    return { enabled, packages, methods, play };
  }

  /** Fixes the price and coins for 72 hours. No coins are added until an administrator has checked the payment. */
  @Post('orders') @UserOnly()
  async create(@Me() me: UserCtx, @Body({ schema: orderBody }) b: z.output<typeof orderBody>) {
    await this.limiter.hit(`recharge:${me.id}`, 30, 3600);
    const { id } = await this.db.tx((tx) => once(tx, me.id, b.requestId, 'recharge_order', async () => {
      if (!(await moneySettings(tx)).payments_enabled) throw conflict('payments_off', 'Coin purchases are not open yet.');
      await lockUser(tx, me.id);
      const open = await tx.one(`SELECT count(*)::int AS n FROM recharge_orders WHERE user_id = $1 AND (status = 'under_review' OR (status = 'pending' AND expires_at > now()))`, [me.id]);
      if (open!.n >= 5) throw conflict('too_many_orders', 'You have five open orders. Finish those first.');
      const p = await tx.one(`SELECT * FROM recharge_packages WHERE id = $1 AND ${ON_SALE}`, [b.packageId]);
      if (!p) throw notFound('Package');
      return (await tx.one('INSERT INTO recharge_orders (user_id, package_id, coins, bonus_coins, price_paisa) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [me.id, p.id, p.coins, p.bonus_coins, p.price_paisa])) as { id: string };
    }));
    return this.one(me, id);
  }

  /** Newest first. */
  @Get('orders') @UserOnly()
  list(@Me() me: UserCtx) { return this.db.query(`${MINE} ORDER BY o.created_at DESC LIMIT 50`, [me.id]); }

  @Get('orders/:id') @UserOnly()
  async one(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    const o = await this.db.one(`${MINE} AND o.id = $2`, [me.id, id]);
    if (!o) throw notFound('Order');
    return o;
  }

  /** "I have paid": the transaction number from the wallet or bank, and a screenshot if there is one. */
  @Post('orders/:id/payment') @UserOnly() @HttpCode(200)
  async pay(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: paymentBody }) b: z.output<typeof paymentBody>) {
    await this.limiter.hit(`recharge:${me.id}`, 30, 3600);
    await explained(this.db.tx(async (tx) => {
      const o = await tx.one('SELECT * FROM recharge_orders WHERE id = $1 AND user_id = $2 FOR UPDATE', [id, me.id]);
      if (!o) throw notFound('Order');
      if (o.status !== 'pending') throw conflict('not_waiting', 'This order is not waiting for a payment.');
      if (o.expires_at < new Date()) throw conflict('expired', 'This order has expired. Please make a new one.');
      if (!await tx.one('SELECT 1 FROM payment_methods WHERE key = $1 AND enabled', [b.method])) throw bad('method_off', 'This payment method is not available.');
      if (await tx.one(`SELECT 1 FROM payments WHERE provider_reference = $1 AND method = $2 AND status IN ('verified','refunded')`, [b.reference, b.method])) throw conflict('reference_used', 'This payment reference already bought coins.');
      if (b.receiptFileId && !await tx.one(`SELECT 1 FROM private_files WHERE id = $1 AND user_id = $2 AND kind = 'receipt'`, [b.receiptFileId, me.id])) throw notFound('Receipt');
      await tx.query('INSERT INTO payments (order_id, method, provider_reference, amount_paisa, receipt_file_id) VALUES ($1,$2,$3,$4,$5)', [id, b.method, b.reference, o.price_paisa, b.receiptFileId ?? null]);
      await tx.query(`UPDATE recharge_orders SET status = 'under_review' WHERE id = $1`, [id]);
    }));
    return this.one(me, id);
  }
}

const listQuery = z.object({ status: z.enum(['pending', 'under_review', 'paid', 'rejected', 'expired', 'refunded']).optional(), q: search, ...period, ...page });
type ListQuery = z.output<typeof listQuery>;
const approveBody = z.object({
  /** Typed from the merchant or bank statement, not from the customer's screenshot. */
  reference: paymentReference, receivedPaisa: paisa, note: z.string().trim().min(3).max(500),
});
const rejectBody = z.object({ reason });
const refundBody = z.object({ reason, refundReference: paymentReference });
const packageBody = z.object({
  name: z.string().trim().min(1).max(60), coins: z.number().int().min(1).max(1e11), bonusCoins: z.number().int().min(0).max(1e11).default(0), pricePaisa: paisa,
  active: z.boolean().default(true), availableFrom: z.iso.datetime({ offset: true }).nullable().default(null), availableUntil: z.iso.datetime({ offset: true }).nullable().default(null), sortOrder: z.number().int().min(0).max(9999).default(0),
  /** The one-time product in Play Console with the same price. */
  playProductId: z.string().trim().regex(/^[a-z0-9][a-z0-9_.]{0,146}$/).nullable().default(null),
}).refine((p) => !p.availableFrom || !p.availableUntil || new Date(p.availableFrom) < new Date(p.availableUntil), 'the end must be after the start');
type PackageBody = z.output<typeof packageBody>;
const methodBody = z.object({ enabled: z.boolean(), instructions: z.string().trim().max(1000) });

@ApiTags('Admin: recharge')
@Controller('v1/admin/recharge')
export class AdminRechargeController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(PlayStore) private readonly store: PlayStore) {}

  private find(s: ListQuery, limit: number, offset: number) {
    const like = `%${s.q.replace(/[\\%_]/g, '\\$&')}%`, reference = s.q.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return this.db.query(
      `SELECT o.id, o.user_id AS "userId", u.public_id AS "userPublicId", u.username, k.name AS package, o.coins, o.bonus_coins AS "bonusCoins", o.price_paisa AS "pricePaisa", o.status,
         o.created_at AS "createdAt", o.ledger_transaction_id AS "transactionId", p.method, p.provider_reference AS reference, p.amount_paisa AS "amountPaisa", p.created_at AS "submittedAt",
         p.first_approved_by IS NOT NULL AND p.status = 'pending' AS "needsSecond", a.name AS "reviewedBy", p.reviewed_at AS "reviewedAt", p.review_note AS "reviewNote", count(*) OVER ()::int AS total
       FROM recharge_orders o JOIN users u ON u.id = o.user_id LEFT JOIN recharge_packages k ON k.id = o.package_id
         LEFT JOIN LATERAL (SELECT * FROM payments WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1) p ON true LEFT JOIN admin_accounts a ON a.id = p.reviewed_by
       WHERE ($1::text IS NULL OR o.status = $1) AND ($2 = '' OR u.public_id::text = $2 OR u.username::text ILIKE $3 OR o.id::text = $2 OR ($4 <> '' AND p.provider_reference IN ($2, $4))) AND ${inPeriod('o.created_at', '$5', '$6')}
       ORDER BY CASE WHEN o.status = 'under_review' THEN p.created_at END ASC NULLS LAST, o.created_at DESC, o.id LIMIT $7 OFFSET $8`,
      [s.status ?? null, s.q, like, reference, s.from ?? null, s.to ?? null, limit, offset]);
  }

  /** Orders waiting for review come first, oldest first. */
  @Get('orders') @Perm('recharge.read')
  async list(@Query({ schema: listQuery }) s: ListQuery) { return paged(await this.find(s, s.limit, (s.page - 1) * s.limit), s.page); }

  @Get('orders/export') @Perm('recharge.read')
  async export(@Admin() a: AdminCtx, @Query({ schema: listQuery }) s: ListQuery) {
    const rows = exportable(paged(await this.find(s, EXPORT_LIMIT + 1, 0), 1).rows);
    await audit(this.db, a, 'recharge.exported', { type: 'report', id: 'recharge' }, { from: s.from, to: s.to, status: s.status, rows: rows.length });
    return rows;
  }

  @Get('orders/:id') @Perm('recharge.read')
  async detail(@Param('id', { schema: uuid }) id: string) {
    const o = await this.db.one(
      `SELECT o.id, o.user_id AS "userId", u.public_id AS "userPublicId", u.username, u.status AS "userStatus", u.created_at AS "userSince", o.coins, o.bonus_coins AS "bonusCoins", o.price_paisa AS "pricePaisa", o.status,
         o.created_at AS "createdAt", o.expires_at AS "expiresAt", o.ledger_transaction_id AS "transactionId", o.refund_transaction_id AS "refundTransactionId", o.refund_reference AS "refundReference", o.refund_shortfall AS "refundShortfall",
         (SELECT count(*)::int FROM recharge_orders x WHERE x.user_id = o.user_id AND x.status = 'paid') AS "paidBefore", (SELECT count(*)::int FROM recharge_orders x WHERE x.user_id = o.user_id AND x.status = 'rejected') AS "rejectedBefore"
       FROM recharge_orders o JOIN users u ON u.id = o.user_id WHERE o.id = $1`, [id]);
    if (!o) throw notFound('Order');
    // The same reference or the same picture on another order is the usual sign of a reused receipt.
    const payments = await this.db.query(
      `SELECT p.id, p.method, p.provider_reference AS reference, p.amount_paisa AS "amountPaisa", p.status, p.receipt_file_id AS "receiptFileId", p.created_at AS "createdAt", p.review_note AS "reviewNote", p.reviewed_at AS "reviewedAt",
         a.name AS "reviewedBy", f.name AS "firstApprovedBy", p.first_approved_by AS "firstApprovedById", p.first_approved_at AS "firstApprovedAt",
         ARRAY(SELECT DISTINCT x.order_id FROM payments x WHERE x.provider_reference = p.provider_reference AND x.order_id <> p.order_id LIMIT 10) AS "sameReference",
         ARRAY(SELECT DISTINCT x.order_id FROM payments x JOIN private_files y ON y.id = x.receipt_file_id JOIN private_files z ON z.id = p.receipt_file_id WHERE y.sha256 = z.sha256 AND x.order_id <> p.order_id LIMIT 10) AS "samePicture"
       FROM payments p LEFT JOIN admin_accounts a ON a.id = p.reviewed_by LEFT JOIN admin_accounts f ON f.id = p.first_approved_by WHERE p.order_id = $1 ORDER BY p.created_at DESC`, [id]);
    return { ...o, payments };
  }

  private async open(tx: Sql, id: string) {
    const o = await tx.one('SELECT * FROM recharge_orders WHERE id = $1 FOR UPDATE', [id]);
    if (!o) throw notFound('Order');
    if (o.status !== 'under_review') throw conflict('not_waiting', 'This order is not waiting for review.');
    return { o, p: (await tx.one(`SELECT * FROM payments WHERE order_id = $1 AND status = 'pending' FOR UPDATE`, [id]))! };
  }

  /**
   * Adds the coins, once. The reference and amount must match the order. A large recharge needs two
   * different administrators; the first approval adds nothing.
   */
  @Post('orders/:id/approve') @Perm('recharge.review', { confirm: true }) @HttpCode(200)
  approve(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: approveBody }) b: z.output<typeof approveBody>) {
    return explained(this.db.tx(async (tx) => {
      const { o, p } = await this.open(tx, id);
      if (b.reference !== p.provider_reference) throw conflict('reference_mismatch', 'The reference on your statement is not the one the customer sent. Reject the order if you cannot find the payment.');
      if (b.receivedPaisa < o.price_paisa) throw conflict('amount_too_low', 'Less money arrived than the price of this order.');
      const user = await lockUser(tx, o.user_id);
      if (user!.status === 'deleted') throw conflict('deleted', 'This account was deleted.');
      const total = o.coins + o.bonus_coins, detail = { orderId: id, coins: o.coins, bonusCoins: o.bonus_coins, receivedPaisa: b.receivedPaisa, reference: b.reference, method: p.method };
      if (p.first_approved_by === a.id) throw forbidden('own_request', 'A different administrator must give the second approval.');
      if (!p.first_approved_by) {
        const today = (await tx.one(`SELECT coalesce(sum(e.amount), 0) AS n FROM ledger_lines e WHERE e.user_id = $1 AND e.kind = 'purchased_coins' AND e.type = 'recharge' AND e.created_at > now() - interval '24 hours'`, [o.user_id]))!.n;
        if (today + total >= (await moneySettings(tx)).recharge_dual_approval_coins) {
          await tx.query('UPDATE payments SET first_approved_by = $2, first_approved_at = now() WHERE id = $1', [p.id, a.id]);
          await audit(tx, a, 'recharge.first_approved', { type: 'user', id: o.user_id }, detail, b.note);
          return { status: 'needs_second_approval' as const, transactionId: null };
        }
      }
      const transactionId = await post(tx, {
        type: 'recharge', reference: `recharge:${id}`, adminId: a.id, reason: b.note, detail,
        entries: [{ user: o.user_id, account: 'purchased_coins', amount: total }, { account: 'sys_coins_issued', amount: -total }],
      });
      await tx.query(`UPDATE payments SET status = 'verified', amount_paisa = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4 WHERE id = $1`, [p.id, b.receivedPaisa, a.id, b.note]);
      await tx.query(`UPDATE recharge_orders SET status = 'paid', ledger_transaction_id = $2 WHERE id = $1`, [id, transactionId]);
      await audit(tx, a, 'recharge.approved', { type: 'user', id: o.user_id }, { ...detail, transactionId }, b.note);
      await notify(tx, o.user_id, 'recharge', { en: ['Coins added', `${n(total)} coins are in your wallet.`], ur: ['کوائنز آ گئے', `${n(total)} کوائنز آپ کے والٹ میں آ گئے ہیں۔`] }, { orderId: id });
      return { status: 'paid' as const, transactionId };
    }));
  }

  @Post('orders/:id/reject') @Perm('recharge.review', { confirm: true }) @HttpCode(200)
  reject(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: rejectBody }) b: z.output<typeof rejectBody>) {
    return this.db.tx(async (tx) => {
      const { o, p } = await this.open(tx, id);
      await tx.query(`UPDATE payments SET status = 'rejected', reviewed_by = $2, reviewed_at = now(), review_note = $3 WHERE id = $1`, [p.id, a.id, b.reason]);
      await tx.query(`UPDATE recharge_orders SET status = 'rejected' WHERE id = $1`, [id]);
      await audit(tx, a, 'recharge.rejected', { type: 'user', id: o.user_id }, { orderId: id, reference: p.provider_reference, method: p.method }, b.reason);
      await notify(tx, o.user_id, 'recharge', { en: ['Payment not accepted', b.reason], ur: ['ادائیگی قبول نہیں ہوئی', b.reason] }, { orderId: id });
      return { status: 'rejected' as const };
    });
  }

  /** Records money sent back to the customer and takes the coins back. Refused when the coins were already spent. */
  @Post('orders/:id/refund') @Perm('recharge.review', { confirm: true }) @HttpCode(200)
  refund(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: refundBody }) b: z.output<typeof refundBody>) {
    return this.db.tx(async (tx) => {
      const o = await tx.one('SELECT * FROM recharge_orders WHERE id = $1 FOR UPDATE', [id]);
      if (!o) throw notFound('Order');
      if (o.status !== 'paid') throw conflict('not_paid', 'Only a paid order can be refunded.');
      const p = (await tx.one(`SELECT * FROM payments WHERE order_id = $1 AND status = 'verified' FOR UPDATE`, [id]))!, total = o.coins + o.bonus_coins;
      if (p.method === 'google_play') throw conflict('refund_at_google', 'Refund this order in Google Play Console. The coins are then taken back by themselves.');
      if (total >= (await moneySettings(tx)).recharge_dual_approval_coins && p.reviewed_by === a.id) throw forbidden('own_request', 'A different administrator must refund a large recharge.');
      const transactionId = await post(tx, {
        type: 'recharge_refund', reference: `recharge_refund:${id}`, adminId: a.id, reason: b.reason, reverses: o.ledger_transaction_id, detail: { orderId: id, refundReference: b.refundReference },
        entries: [{ user: o.user_id, account: 'purchased_coins', amount: -total }, { account: 'sys_coins_issued', amount: total }],
      });
      await tx.query(`UPDATE payments SET status = 'refunded' WHERE id = $1`, [p.id]);
      await tx.query(`UPDATE recharge_orders SET status = 'refunded', refund_transaction_id = $2, refund_reference = $3 WHERE id = $1`, [id, transactionId, b.refundReference]);
      await audit(tx, a, 'recharge.refunded', { type: 'user', id: o.user_id }, { orderId: id, transactionId, refundReference: b.refundReference, coins: total }, b.reason);
      await notify(tx, o.user_id, 'recharge', { en: ['Recharge refunded', b.reason], ur: ['ریچارج واپس کر دیا گیا', b.reason] }, { orderId: id });
      return { status: 'refunded' as const, transactionId };
    });
  }

  /** Coins for PKR 1,000 at the official rate, to check a package against. */
  @Get('rates') @Perm('recharge.read')
  async rates() { return { official: (await moneySettings(this.db)).official_coins_per_1000_pkr }; }

  @Get('packages') @Perm('recharge.read')
  packages() { return this.db.query(`SELECT ${PACKAGE}, (SELECT count(*)::int FROM recharge_orders o WHERE o.package_id = k.id AND o.status = 'paid') AS sold FROM recharge_packages k ORDER BY sort_order, price_paisa`); }

  private savePackage(a: AdminCtx, id: string | null, b: PackageBody) {
    const values = [b.name, b.coins, b.bonusCoins, b.pricePaisa, b.active, b.availableFrom, b.availableUntil, b.sortOrder, b.playProductId];
    return explained(this.db.tx(async (tx) => {
      // Catches rupees typed as paisa and extra zeros before anyone buys at that price.
      if (b.pricePaisa * 2 < priceAt(b.coins + b.bonusCoins, (await moneySettings(tx)).official_coins_per_1000_pkr)) throw bad('price_too_low', 'This gives more than twice the coins of the official rate. Check the price and coins.');
      const before = id && await tx.one(`SELECT ${PACKAGE} FROM recharge_packages WHERE id = $1 FOR UPDATE`, [id]);
      if (id && !before) throw notFound('Package');
      const row = id
        ? await tx.one(`UPDATE recharge_packages SET name=$1, coins=$2, bonus_coins=$3, price_paisa=$4, active=$5, available_from=$6, available_until=$7, sort_order=$8, play_product_id=$9 WHERE id = $10 RETURNING ${PACKAGE}`, [...values, id])
        : await tx.one(`INSERT INTO recharge_packages (name, coins, bonus_coins, price_paisa, active, available_from, available_until, sort_order, play_product_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING ${PACKAGE}`, values);
      await audit(tx, a, id ? 'recharge.package_changed' : 'recharge.package_created', { type: 'package', id: row!.id }, { before, after: row });
      return row;
    }));
  }
  /** Orders already made keep their old price and coins. */
  @Post('packages') @Perm('recharge.configure', { confirm: true })
  createPackage(@Admin() a: AdminCtx, @Body({ schema: packageBody }) b: PackageBody) { return this.savePackage(a, null, b); }
  @Put('packages/:id') @Perm('recharge.configure', { confirm: true })
  updatePackage(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: packageBody }) b: PackageBody) { return this.savePackage(a, id, b); }
  @Delete('packages/:id') @Perm('recharge.configure', { confirm: true }) @HttpCode(204)
  async deletePackage(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    await this.db.tx(async (tx) => {
      const row = await tx.one(`DELETE FROM recharge_packages WHERE id = $1 RETURNING ${PACKAGE}`, [id]);
      if (!row) throw notFound('Package');
      await audit(tx, a, 'recharge.package_deleted', { type: 'package', id }, { before: row });
    });
  }

  @Get('methods') @Perm('recharge.read')
  async methods() { return (await this.db.query('SELECT key, name, enabled, instructions FROM payment_methods ORDER BY name')).map((m) => ({ ...m, manual: MANUAL.includes(m.key), connected: this.connected(m.key) })); }

  private connected(key: string) { return MANUAL.includes(key) || (key === 'google_play' && this.store.enabled); }
  /** Instructions are shown to customers: the account to pay into, and its title. */
  @Put('methods/:key') @Perm('recharge.configure', { confirm: true }) @HttpCode(204)
  async updateMethod(@Admin() a: AdminCtx, @Param('key') key: string, @Body({ schema: methodBody }) b: z.output<typeof methodBody>) {
    if (b.enabled && !this.connected(key)) throw conflict('not_connected', 'This method is not connected yet, so it cannot be turned on.');
    if (b.enabled && MANUAL.includes(key) && b.instructions.length < 10) throw bad('instructions_required', 'Write where customers must send the money.');
    await this.db.tx(async (tx) => {
      const before = await tx.one('SELECT enabled, instructions FROM payment_methods WHERE key = $1 FOR UPDATE', [key]);
      if (!before) throw notFound('Payment method');
      await tx.query('UPDATE payment_methods SET enabled = $2, instructions = $3 WHERE key = $1', [key, b.enabled, b.instructions]);
      await audit(tx, a, 'recharge.method_changed', { type: 'payment_method', id: key }, { before, after: b });
    });
  }
}
