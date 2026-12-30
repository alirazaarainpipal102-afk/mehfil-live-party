import { Body, Controller, HttpCode, Inject, Injectable, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { AppError, conflict } from '../common/errors.js';
import { GoogleAccess } from '../common/google.js';
import { Limiter } from '../common/limiter.js';
import { post } from '../ledger/ledger.js';
import { lockUser, notify } from './shared.js';

const n = (v: number) => v.toLocaleString('en');

export interface PlayPurchase { state: 'purchased' | 'cancelled' | 'pending'; accountId?: string; orderId?: string; quantity: number; kind: 'paid' | 'test' | 'other' }

/** What the server asks Google Play. Google's answer decides, never the phone's. */
export abstract class PlayStore {
  abstract readonly enabled: boolean;
  /** Null: Google does not know this purchase. */
  abstract purchase(productId: string, token: string): Promise<PlayPurchase | null>;
  /** Confirms delivery, and lets the person buy the same package again. */
  abstract consume(productId: string, token: string): Promise<void>;
  /** Purchase tokens refunded or charged back in the last 30 days, the longest Google allows. */
  abstract voided(): Promise<string[]>;
}

/** Google Play Developer API v3. Off until GOOGLE_PLAY_SERVICE_ACCOUNT is set. */
@Injectable()
export class GooglePlay extends PlayStore {
  private readonly access?: GoogleAccess;
  private readonly base: string;
  constructor(@Inject(CONFIG) config: Config) {
    super();
    if (config.GOOGLE_PLAY_SERVICE_ACCOUNT) this.access = new GoogleAccess(config.GOOGLE_PLAY_SERVICE_ACCOUNT, 'https://www.googleapis.com/auth/androidpublisher');
    this.base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${config.GOOGLE_PLAY_PACKAGE}/purchases`;
  }
  get enabled() { return !!this.access; }

  private async call(method: string, path: string) {
    const r = await fetch(`${this.base}${path}`, { method, headers: { authorization: `Bearer ${await this.access!.token()}` }, signal: AbortSignal.timeout(10_000) });
    if (r.status === 401) this.access!.forget();
    return r;
  }
  private product(productId: string, token: string) { return `/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`; }

  async purchase(productId: string, token: string): Promise<PlayPurchase | null> {
    const r = await this.call('GET', this.product(productId, token));
    if ([400, 404, 410].includes(r.status)) return null;
    if (!r.ok) throw new Error(`Google Play answered ${r.status}`);
    const p = await r.json() as { purchaseState?: number; purchaseType?: number; obfuscatedExternalAccountId?: string; orderId?: string; quantity?: number };
    const state = p.purchaseState === 0 ? 'purchased' : p.purchaseState === 2 ? 'pending' : 'cancelled';
    // purchaseType is absent for a normal payment; 0 is a test account, the others were not paid for.
    return { state, accountId: p.obfuscatedExternalAccountId, orderId: p.orderId, quantity: p.quantity ?? 1, kind: p.purchaseType === undefined ? 'paid' : p.purchaseType === 0 ? 'test' : 'other' };
  }
  async consume(productId: string, token: string) {
    const r = await this.call('POST', `${this.product(productId, token)}:consume`);
    if (r.ok) return;
    // The phone may have confirmed it first.
    const now = await this.call('GET', this.product(productId, token));
    if (now.ok && (await now.json() as { consumptionState?: number }).consumptionState === 1) return;
    throw new Error(`Google Play answered ${r.status}`);
  }
  async voided() {
    const tokens: string[] = [];
    for (let next = '', i = 0; i < 100; i++) {
      const r = await this.call('GET', `/voidedpurchases?type=0&maxResults=1000${next && `&token=${encodeURIComponent(next)}`}`);
      if (!r.ok) throw new Error(`Google Play answered ${r.status}`);
      const b = await r.json() as { voidedPurchases?: { purchaseToken: string }[]; tokenPagination?: { nextPageToken?: string } };
      tokens.push(...(b.voidedPurchases ?? []).map((v) => v.purchaseToken));
      next = b.tokenPagination?.nextPageToken ?? '';
      if (!next) break;
    }
    return tokens;
  }
}

@Injectable()
export class PlayPurchases {
  constructor(@Inject(Db) private readonly db: Db, @Inject(PlayStore) private readonly store: PlayStore, @Inject(CONFIG) private readonly config: Config) {}

  /** What this person can buy through Google Play, or null when it is closed for them. */
  async shelf(userId: string) {
    if (!this.store.enabled || !await this.db.one(`SELECT 1 FROM payment_methods WHERE key = 'google_play' AND enabled`)) return null;
    if (await this.db.one('SELECT 1 FROM recharge_orders WHERE user_id = $1 AND refund_shortfall > 0', [userId])) return null;
    // Google ties the purchase to this account, so nobody can claim another person's purchase.
    return { accountId: userId };
  }

  private async confirm(orderId: string, productId: string, token: string) {
    try {
      await this.store.consume(productId, token);
      await this.db.query('UPDATE play_purchases SET consumed_at = now() WHERE order_id = $1', [orderId]);
    } catch (e) { console.error('Google Play confirmation will be tried again:', (e as Error).message); }
  }

  /**
   * Adds the coins of a purchase once. A purchase that Google confirms is honoured even when purchases were
   * closed or the package was hidden in the meantime, because the person has already paid.
   */
  async claim(userId: string, productId: string, token: string): Promise<{ status: 'paid' | 'pending'; orderId: string | null }> {
    const known = async () => {
      const k = await this.db.one('SELECT p.order_id, p.consumed_at, o.user_id FROM play_purchases p JOIN recharge_orders o ON o.id = p.order_id WHERE p.purchase_token = $1', [token]);
      if (k && k.user_id !== userId) throw conflict('other_account', 'This purchase belongs to another account.');
      if (k && !k.consumed_at) await this.confirm(k.order_id, productId, token);
      return k && { status: 'paid' as const, orderId: k.order_id as string };
    };
    const before = await known();
    if (before) return before;
    if (!this.store.enabled) throw conflict('payments_off', 'Google Play purchases are not open yet.');
    const p = await this.store.purchase(productId, token).catch((e: Error) => {
      console.error('Google Play:', e.message);
      throw new AppError(503, 'play_unavailable', 'Google Play could not be asked. Your purchase is safe; it will be tried again.');
    });
    if (!p || p.state === 'cancelled') throw conflict('purchase_invalid', 'Google Play does not confirm this purchase.');
    if (p.accountId !== userId) throw conflict('other_account', 'This purchase belongs to another account.');
    if (p.state === 'pending') return { status: 'pending', orderId: null };
    // Coins can end as money, so a purchase nobody paid for must not create any.
    if (p.kind === 'other' || (p.kind === 'test' && !this.config.GOOGLE_PLAY_TEST_PURCHASES)) throw conflict('purchase_invalid', 'This purchase was not paid for.');
    try {
      const orderId = await this.db.tx(async (tx) => {
        await lockUser(tx, userId);
        const k = await tx.one('SELECT * FROM recharge_packages WHERE play_product_id = $1', [productId]);
        if (!k) throw conflict('purchase_invalid', 'This product is not a coin package.');
        const coins = k.coins * p.quantity, bonus = k.bonus_coins * p.quantity, price = k.price_paisa * p.quantity, total = coins + bonus, reference = p.orderId ?? token.slice(0, 40);
        const id = (await tx.one('INSERT INTO recharge_orders (user_id, package_id, coins, bonus_coins, price_paisa) VALUES ($1,$2,$3,$4,$5) RETURNING id', [userId, k.id, coins, bonus, price]))!.id as string;
        await tx.query('INSERT INTO play_purchases (order_id, purchase_token, product_id, test) VALUES ($1,$2,$3,$4)', [id, token, productId, p.kind === 'test']);
        const transactionId = await post(tx, {
          type: 'recharge', reference: `recharge:${id}`, detail: { orderId: id, coins, bonusCoins: bonus, reference, method: 'google_play' },
          entries: [{ user: userId, account: 'purchased_coins', amount: total }, { account: 'sys_coins_issued', amount: -total }],
        });
        await tx.query(`INSERT INTO payments (order_id, method, provider_reference, amount_paisa, status, reviewed_at, review_note) VALUES ($1,'google_play',$2,$3,'verified',now(),'Confirmed by Google Play')`, [id, reference, price]);
        await tx.query(`UPDATE recharge_orders SET status = 'paid', ledger_transaction_id = $2 WHERE id = $1`, [id, transactionId]);
        await notify(tx, userId, 'recharge', { en: ['Coins added', `${n(total)} coins are in your wallet.`], ur: ['کوائنز آ گئے', `${n(total)} کوائنز آپ کے والٹ میں آ گئے ہیں۔`] }, { orderId: id });
        return id;
      });
      await this.confirm(orderId, productId, token);
      return { status: 'paid', orderId };
    } catch (e) {
      // The same purchase arrived twice at once; the other request added the coins.
      const other = isDuplicate(e) && await known();
      if (other) return other;
      throw e;
    }
  }

  /** Takes back what is still owed for a refunded purchase, as far as the balance reaches. */
  private async collect(tx: Sql, o: Record<string, any>, owed: number) {
    await lockUser(tx, o.user_id);
    const balance = (await tx.one(`SELECT balance FROM accounts WHERE user_id = $1 AND kind = 'purchased_coins' FOR UPDATE`, [o.user_id]))?.balance ?? 0, take = Math.min(balance, owed);
    const transactionId = take > 0 ? await post(tx, {
      type: 'recharge_refund', reference: `play_refund:${o.id}:${owed}`, reason: 'Refunded by Google Play', detail: { orderId: o.id, owedBefore: owed },
      entries: [{ user: o.user_id, account: 'purchased_coins', amount: -take }, { account: 'sys_coins_issued', amount: take }],
    }) : null;
    return { transactionId, left: owed - take };
  }

  /** Repeats confirmations that failed, and follows refunds made at Google. */
  async run() {
    if (!this.store.enabled) return;
    for (const p of await this.db.query(`SELECT * FROM play_purchases WHERE consumed_at IS NULL AND voided_at IS NULL AND created_at > now() - interval '7 days' LIMIT 200`)) await this.confirm(p.order_id, p.product_id, p.purchase_token);
    const tokens = await this.store.voided();
    const fresh = tokens.length ? await this.db.query('SELECT order_id FROM play_purchases WHERE voided_at IS NULL AND purchase_token = ANY($1)', [tokens]) : [];
    for (const { order_id: id } of fresh) await this.db.tx(async (tx) => {
      const o = (await tx.one('SELECT * FROM recharge_orders WHERE id = $1 FOR UPDATE', [id]))!;
      if (o.status !== 'paid') return;
      const { transactionId, left } = await this.collect(tx, o, o.coins + o.bonus_coins);
      await tx.query(`UPDATE payments SET status = 'refunded' WHERE order_id = $1 AND status = 'verified'`, [id]);
      await tx.query(`UPDATE recharge_orders SET status = 'refunded', refund_transaction_id = $2, refund_reference = 'GOOGLE_PLAY', refund_shortfall = $3 WHERE id = $1`, [id, transactionId, left]);
      await tx.query('UPDATE play_purchases SET voided_at = now() WHERE order_id = $1', [id]);
      await notify(tx, o.user_id, 'recharge', { en: ['Purchase refunded', 'Google Play returned your money, so the coins were taken back.'], ur: ['خریداری واپس ہو گئی', 'گوگل پلے نے آپ کی رقم واپس کر دی، اس لیے کوائنز واپس لے لیے گئے۔'] }, { orderId: id });
    });
    for (const { id } of await this.db.query(`SELECT o.id FROM recharge_orders o JOIN accounts a ON a.user_id = o.user_id AND a.kind = 'purchased_coins' WHERE o.refund_shortfall > 0 AND a.balance > 0`)) await this.db.tx(async (tx) => {
      const o = (await tx.one('SELECT * FROM recharge_orders WHERE id = $1 FOR UPDATE', [id]))!;
      if (o.refund_shortfall === 0) return;
      const { transactionId, left } = await this.collect(tx, o, o.refund_shortfall);
      if (transactionId) await tx.query('UPDATE recharge_orders SET refund_shortfall = $2, refund_transaction_id = coalesce(refund_transaction_id, $3) WHERE id = $1', [id, left, transactionId]);
    });
  }
}

const claimBody = z.object({ productId: z.string().regex(/^[a-z0-9][a-z0-9_.]{0,146}$/), purchaseToken: z.string().regex(/^[\w.:-]{10,2000}$/) });

@ApiTags('Recharge') @ApiBearerAuth()
@Controller('v1/recharge/play')
export class PlayController {
  constructor(@Inject(PlayPurchases) private readonly purchases: PlayPurchases, @Inject(Limiter) private readonly limiter: Limiter) {}
  /** Sent by the Play Store version of the app after a purchase. "pending" means Google is still waiting for the money. Safe to repeat. */
  @Post() @UserOnly() @HttpCode(200)
  async claim(@Me() me: UserCtx, @Body({ schema: claimBody }) b: z.output<typeof claimBody>) {
    await this.limiter.hit(`play:${me.id}`, 60, 3600);
    return this.purchases.claim(me.id, b.productId, b.purchaseToken);
  }
}
