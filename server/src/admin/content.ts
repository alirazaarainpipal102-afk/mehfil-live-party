import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { GIFT, Gifts, GoldenGlory, requestId } from '../content/gifts.js';
import { Lucky } from '../content/lucky.js';
import { checkMedia, mediaPath } from '../content/media.js';
import { DECOR, ofKind, OFFERS, PLACEMENTS, storeKind, type StoreKind } from '../content/store.js';
import { once } from '../ledger/ledger.js';
import { checkEconomy } from '../money/shared.js';
import { audit } from './audit.js';
import { RANGE, range } from './dashboard.js';

const uuid = z.uuid();
const time = z.iso.datetime({ offset: true }).nullable();
const coins = z.number().int().min(1).max(1e12);
const animationMs = z.number().int().min(0).max(30_000);
const gift = z.object({
  name: z.string().trim().min(1).max(40), nameUr: z.string().trim().max(40), category: z.string().max(40), priceCoins: coins,
  imageUrl: mediaPath, animationUrl: mediaPath, animationMs, enabled: z.boolean(), availableFrom: time, availableUntil: time, sortOrder: z.number().int().min(0).max(100_000),
}).refine((g) => !g.availableFrom || !g.availableUntil || new Date(g.availableFrom) < new Date(g.availableUntil), 'the end must be after the start');
type GiftInput = z.output<typeof gift>;
const settings = z.object({ receiverShareBps: z.number().int().min(0).max(10_000), sendingEnabled: z.boolean(), bannerMinCoins: z.number().int().min(100_000).max(1e12).optional(), reason: z.string().trim().min(5).max(500) });
const lucky = z.object({
  enabled: z.boolean(), odds: z.array(z.object({ multiplier: z.number().int().min(1).max(1000), weight: z.number().int().min(1).max(1_000_000) })).min(1).max(12), reason: z.string().trim().min(5).max(500),
}).refine((l) => new Set(l.odds.map((o) => o.multiplier)).size === l.odds.length, 'each multiplier may appear once');
const page = { page: z.coerce.number().int().min(1).max(10_000).default(1) };
const PAGE = 25;
const transactions = z.object({ q: z.string().trim().max(60).default(''), view: z.enum(['all', 'golden_glory', 'duplicates', 'reversed']).default('all'), ...page });
const reversal = z.object({ reason: z.string().trim().min(5).max(500), requestId });
const collectors = z.object({ q: z.string().trim().max(60).default(''), complete: z.enum(['true', 'false']).optional(), ...page });
const decor = z.object({
  name: z.string().trim().min(1).max(40), assetUrl: mediaPath, priceCoins: coins.nullable(), durationDays: z.number().int().min(1).max(3650).nullable(),
  /** Other times it is sold for; days null means for ever. */
  moreOffers: z.array(z.object({ days: z.number().int().min(1).max(3650).nullable(), priceCoins: coins }).strict()).max(4).default([]),
  eligibility: z.enum(['all', 'vip', 'svip', 'golden_glory', 'event']), minLevel: z.number().int().min(0).max(10), active: z.boolean(), animationMs: animationMs.default(3000),
}).refine((d) => d.eligibility !== 'event' || d.priceCoins === null, 'event items are not for sale')
  .refine((d) => d.priceCoins !== null || !d.moreOffers.length, 'set the first price before other offers')
  .refine((d) => new Set([d.durationDays, ...d.moreOffers.map((o) => o.days)]).size === d.moreOffers.length + 1, 'each offer needs a different time')
  .refine((d) => d.eligibility === 'vip' || d.eligibility === 'svip' || d.minLevel === 0, 'a lowest level needs VIP or SVIP');
type Decor = z.output<typeof decor>;
/** Offers as the table holds them. */
const stored = (offers: Decor['moreOffers']) => JSON.stringify(offers.map((o) => ({ days: o.days, coins: o.priceCoins })));
const banner = z.object({
  placement: z.enum(PLACEMENTS), title: z.string().trim().min(1).max(80), imageUrl: mediaPath.refine((v) => v !== '', 'a picture is needed'),
  /** Empty, a page of the app such as /wallet, or an https address. */
  destination: z.string().trim().max(500).regex(/^($|\/(?!\/)[^\s\\]*$|https:\/\/[^\s\\]+$)/, 'must be empty, a page such as /wallet, or an https address'),
  priority: z.number().int().min(0).max(1000), active: z.boolean(), startsAt: time, endsAt: time,
}).refine((b) => !b.startsAt || !b.endsAt || new Date(b.startsAt) < new Date(b.endsAt), 'the end must be after the start');
type Banner = z.output<typeof banner>;

/** Text for ILIKE in which % and _ mean themselves. */
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

@ApiTags('Admin: gifts')
@Controller('v1/admin/gifts')
export class AdminGiftsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Gifts) private readonly gifts: Gifts, @Inject(Lucky) private readonly lucky: Lucky) {}

  @Get() @Perm('content.read')
  async list() {
    const [categories, gifts, settings, odds, milestones] = await Promise.all([
      this.db.query('SELECT key, name FROM gift_categories ORDER BY sort_order'),
      this.db.query(`SELECT ${GIFT}, g.enabled, g.available_from AS "availableFrom", g.available_until AS "availableUntil", g.sort_order AS "sortOrder" FROM gifts g JOIN gift_categories c ON c.key = g.category ORDER BY c.sort_order, g.sort_order, g.price_coins, g.id`),
      this.gifts.settings(), this.lucky.odds(this.db), this.lucky.milestones(this.db),
    ]);
    return { categories, gifts, settings, lucky: { enabled: settings.luckyEnabled, odds, milestones } };
  }

  /** Share of a gift's price that becomes the receiver's Eligible Earnings, and whether gifts are open. Applies to later gifts only. */
  @Put('settings') @Perm('settings.manage', { confirm: true }) @HttpCode(204)
  async change(@Admin() a: AdminCtx, @Body({ schema: settings }) b: z.output<typeof settings>) {
    await this.db.tx(async (tx) => {
      await tx.query(`SELECT 1 FROM app_settings WHERE key IN ('gift_banner_min_coins', 'gift_receiver_share_bps', 'gifts_enabled') ORDER BY key FOR UPDATE`);
      const { luckyEnabled: _, ...before } = await this.gifts.settings(tx), after = { receiverShareBps: b.receiverShareBps, sendingEnabled: b.sendingEnabled, bannerMinCoins: b.bannerMinCoins ?? before.bannerMinCoins };
      await tx.query(`UPDATE app_settings SET value = CASE key WHEN 'gifts_enabled' THEN to_jsonb($1::boolean) WHEN 'gift_banner_min_coins' THEN to_jsonb($4::bigint) ELSE to_jsonb($2::int) END, updated_by = $3, updated_at = now() WHERE key IN ('gift_banner_min_coins', 'gift_receiver_share_bps', 'gifts_enabled')`, [b.sendingEnabled, b.receiverShareBps, a.id, after.bannerMinCoins]);
      await checkEconomy(tx);
      await audit(tx, a, 'gift.settings_changed', { type: 'settings', id: 'gifts' }, { before, after }, b.reason);
    });
  }

  /** Whether lucky gifts can be sent, and the chances. People see the new chances at once; prizes stay points. */
  @Put('lucky') @Perm('settings.manage', { confirm: true }) @HttpCode(204)
  async changeLucky(@Admin() a: AdminCtx, @Body({ schema: lucky }) b: z.output<typeof lucky>) {
    await this.db.tx(async (tx) => {
      const s = await tx.one(`SELECT value::text::boolean AS enabled FROM app_settings WHERE key = 'lucky_gifts_enabled' FOR UPDATE`), before = { enabled: s!.enabled, odds: await this.lucky.odds(tx) };
      await tx.query(`UPDATE app_settings SET value = to_jsonb($1::boolean), updated_by = $2, updated_at = now() WHERE key = 'lucky_gifts_enabled'`, [b.enabled, a.id]);
      await tx.query('DELETE FROM lucky_odds');
      await tx.query('INSERT INTO lucky_odds SELECT * FROM unnest($1::int[], $2::int[])', [b.odds.map((o) => o.multiplier), b.odds.map((o) => o.weight)]);
      await audit(tx, a, 'gift.lucky_changed', { type: 'settings', id: 'lucky_gifts' }, { before, after: { enabled: b.enabled, odds: b.odds } }, b.reason);
    });
  }

  @Get('analytics') @Perm('content.read')
  async analytics(@Query({ schema: range }) r: z.output<typeof range>) {
    const gifts = await this.db.query(
      `SELECT g.id, g.name, g.category, count(t.id)::int AS sends, coalesce(sum(t.quantity), 0) AS quantity, coalesce(sum(t.total_coins), 0) AS coins, coalesce(sum(t.receiver_earnings), 0) AS earnings, count(DISTINCT t.sender_id)::int AS senders
       FROM gifts g LEFT JOIN gift_transactions t ON t.gift_id = g.id AND t.status = 'completed' AND t.created_at BETWEEN ${RANGE} GROUP BY g.id ORDER BY coins DESC, sends DESC, g.name`, [r.from, r.to]);
    const sum = (k: string) => gifts.reduce((n, g) => n + g[k], 0) as number;
    return { totals: { sends: sum('sends'), quantity: sum('quantity'), coins: sum('coins'), earnings: sum('earnings') }, gifts };
  }

  /** `duplicates` lists Golden Glory gifts sent again by the same person to the same person within ten minutes. */
  @Get('transactions') @Perm('wallets.read')
  async transactions(@Query({ schema: transactions }) q: z.output<typeof transactions>) {
    const where = `($1 = '' OR t.id::text = $1 OR s.public_id::text = $1 OR r.public_id::text = $1 OR s.username::text ILIKE $2 OR r.username::text ILIKE $2) AND ` + {
      all: 'true', golden_glory: 'g.golden_glory_position IS NOT NULL', reversed: `t.status = 'reversed'`,
      duplicates: `g.golden_glory_position IS NOT NULL AND t.status = 'completed' AND EXISTS (SELECT 1 FROM gift_transactions o WHERE o.sender_id = t.sender_id AND o.receiver_id = t.receiver_id AND o.gift_id = t.gift_id AND o.id <> t.id AND o.status = 'completed'
        AND (o.created_at, o.id) < (t.created_at, t.id) AND o.created_at > t.created_at - interval '10 minutes')`,
    }[q.view];
    const from = `FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id JOIN users s ON s.id = t.sender_id JOIN users r ON r.id = t.receiver_id WHERE ${where}`;
    const args = [q.q, like(q.q)];
    const [rows, total] = await Promise.all([
      this.db.query(
        `SELECT t.id, g.name AS gift, t.quantity, t.total_coins AS "totalCoins", t.receiver_earnings AS "receiverEarnings", t.status, t.created_at AS "createdAt", t.ledger_transaction_id AS "ledgerTransactionId",
           s.id AS "senderId", s.username AS "senderName", r.id AS "receiverId", r.username AS "receiverName",
           EXISTS (SELECT 1 FROM approval_requests p WHERE p.status = 'pending' AND p.action = 'gift_reversal' AND p.payload->>'giftTransactionId' = t.id::text) AS "reversalPending"
         ${from} ORDER BY t.created_at DESC, t.id LIMIT ${PAGE} OFFSET $3`, [...args, (q.page - 1) * PAGE]),
      this.db.one(`SELECT count(*)::int AS n ${from}`, args),
    ]);
    return { total: total!.n as number, page: q.page, transactions: rows };
  }

  /** Undoes one gift through the ledger. From the dual-approval threshold on, a second administrator must agree first. */
  @Post('transactions/:id/reverse') @Perm('wallets.adjust', { confirm: true }) @HttpCode(200)
  reverse(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: reversal }) b: z.output<typeof reversal>) {
    return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, `gift_reversal:${id}`, async () => {
      // One reversal per administrator at a time, so parallel requests cannot slip under the threshold.
      await tx.query('SELECT 1 FROM admin_accounts WHERE id = $1 FOR UPDATE', [a.id]);
      const t = await tx.one(`SELECT t.receiver_id, t.total_coins, t.status, g.name FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id WHERE t.id = $1 FOR UPDATE OF t`, [id]);
      if (!t) throw notFound('Gift transaction');
      if (t.status !== 'completed') throw conflict('already_reversed', 'This gift was already reversed.');
      const { threshold, recent } = (await tx.one(
        `SELECT (SELECT value::text::bigint FROM app_settings WHERE key = 'dual_approval_threshold') AS threshold,
           coalesce((SELECT sum(e.amount) FROM ledger_lines e WHERE e.type = 'reversal' AND e.admin_id = $1 AND e.kind = 'purchased_coins' AND e.reference LIKE 'gift_reversal:%' AND e.created_at > now() - interval '24 hours'), 0) AS recent`, [a.id]))!;
      if (recent + t.total_coins < threshold) return { status: 'reversed' as const, ...await this.gifts.reverse(tx, a, id, { requestedBy: a.id, reason: b.reason }) };
      if (await tx.one(`SELECT 1 FROM approval_requests WHERE status = 'pending' AND action = 'gift_reversal' AND payload->>'giftTransactionId' = $1`, [id])) throw conflict('already_requested', 'This reversal is already waiting for approval.');
      const payload = { userId: t.receiver_id, giftTransactionId: id, gift: t.name, amount: t.total_coins };
      const r = (await tx.one(`INSERT INTO approval_requests (action, payload, reason, requested_by) VALUES ('gift_reversal', $1, $2, $3) RETURNING id`, [payload, b.reason, a.id]))!;
      await audit(tx, a, 'gift.reversal_requested', { type: 'user', id: t.receiver_id }, { ...payload, approvalId: r.id }, b.reason);
      return { status: 'needs_approval' as const, approvalId: r.id as string };
    }));
  }

  @Post() @Perm('content.manage', { confirm: true })
  create(@Admin() a: AdminCtx, @Body({ schema: gift }) b: GiftInput) {
    return this.db.tx(async (tx) => {
      if (b.category === 'golden_glory') throw conflict('golden_glory_fixed', 'Golden Glory always has exactly ten gifts.');
      await this.check(tx, b);
      const id = (await tx.one(
        `INSERT INTO gifts (code, name, name_ur, category, price_coins, image_url, animation_url, animation_ms, enabled, available_from, available_until, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
        [`gift_${randomBytes(5).toString('hex')}`, ...this.values(b)]))!.id as string;
      await audit(tx, a, 'gift.created', { type: 'gift', id }, { after: b });
      return { id };
    });
  }

  /** Golden Glory gifts keep their price, category and schedule; only names, artwork and order change. */
  @Put(':id') @Perm('content.manage', { confirm: true }) @HttpCode(204)
  async update(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: gift }) b: GiftInput) {
    await this.db.tx(async (tx) => {
      const g = await tx.one('SELECT * FROM gifts WHERE id = $1 FOR UPDATE', [id]);
      if (!g) throw notFound('Gift');
      if (g.golden_glory_position ? b.category !== 'golden_glory' || b.priceCoins !== g.price_coins || b.availableFrom || b.availableUntil : b.category === 'golden_glory') {
        throw conflict('golden_glory_fixed', 'The ten Golden Glory gifts, their prices and their availability dates are fixed.');
      }
      await this.check(tx, b);
      await tx.query(
        `UPDATE gifts SET name = $2, name_ur = $3, category = $4, price_coins = $5, image_url = $6, animation_url = $7, animation_ms = $8, enabled = $9, available_from = $10, available_until = $11, sort_order = $12 WHERE id = $1`, [id, ...this.values(b)]);
      await audit(tx, a, 'gift.updated', { type: 'gift', id }, { before: g, after: b });
    });
  }

  private values(b: GiftInput) { return [b.name, b.nameUr, b.category, b.priceCoins, b.imageUrl, b.animationUrl, b.animationMs, b.enabled, b.availableFrom, b.availableUntil, b.sortOrder]; }
  private async check(tx: Sql, b: GiftInput) {
    if (!await tx.one('SELECT 1 FROM gift_categories WHERE key = $1', [b.category])) throw notFound('Category');
    await checkMedia(tx, b.imageUrl);
    await checkMedia(tx, b.animationUrl, true);
  }
}

@ApiTags('Admin: Golden Glory')
@Controller('v1/admin/golden-glory')
export class AdminGoldenGloryController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(GoldenGlory) private readonly glory: GoldenGlory) {}

  @Get() @Perm('golden_glory.read')
  async overview() {
    const [gifts, totals] = await Promise.all([
      this.db.query(
        `SELECT ${GIFT}, g.enabled, (SELECT count(*)::int FROM golden_glory_collections c WHERE c.gift_id = g.id) AS holders,
           (SELECT coalesce(sum(quantity), 0) FROM gift_transactions t WHERE t.gift_id = g.id AND t.status = 'completed') AS sent
         FROM gifts g WHERE g.golden_glory_position IS NOT NULL ORDER BY g.golden_glory_position`),
      this.db.one('SELECT (SELECT count(DISTINCT user_id)::int FROM golden_glory_collections) AS collectors, (SELECT count(*)::int FROM golden_glory_completions) AS holders'),
    ]);
    return { ...totals, gifts };
  }

  @Get('collectors') @Perm('golden_glory.read')
  async collectors(@Query({ schema: collectors }) q: z.output<typeof collectors>) {
    const from = `FROM (SELECT user_id, count(*)::int AS collected, max(received_at) AS last_at FROM golden_glory_collections GROUP BY 1) c JOIN users u ON u.id = c.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN golden_glory_completions d ON d.user_id = u.id
      WHERE ($1 = '' OR u.public_id::text = $1 OR u.username::text ILIKE $2 OR p.display_name ILIKE $2) AND ($3::boolean IS NULL OR (d.user_id IS NOT NULL) = $3)`;
    const args = [q.q, like(q.q), q.complete === undefined ? null : q.complete === 'true'];
    const [users, total] = await Promise.all([
      this.db.query(`SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName", c.collected, c.last_at AS "lastReceivedAt", d.completed_at AS "completedAt" ${from} ORDER BY c.collected DESC, c.last_at, u.id LIMIT ${PAGE} OFFSET $4`, [...args, (q.page - 1) * PAGE]),
      this.db.one(`SELECT count(*)::int AS n ${from}`, args),
    ]);
    return { total: total!.n as number, page: q.page, users };
  }

  /** The gift transaction behind each collected gift, and the rewards that were issued. */
  @Get('users/:id') @Perm('golden_glory.read')
  async person(@Param('id', { schema: uuid }) id: string) {
    const u = await this.db.one('SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName" FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1', [id]);
    if (!u) throw notFound('User');
    const [showcase, records, rewards] = await Promise.all([
      this.glory.showcase(this.db, id),
      this.db.query(
        `SELECT t.id, t.gift_id AS "giftId", t.quantity, t.status, t.created_at AS "createdAt", s.id AS "senderId", s.username AS "senderName", c.gift_transaction_id IS NOT NULL AS "countsForCollection"
         FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id JOIN users s ON s.id = t.sender_id LEFT JOIN golden_glory_collections c ON c.gift_transaction_id = t.id
         WHERE t.receiver_id = $1 AND g.golden_glory_position IS NOT NULL ORDER BY t.created_at DESC LIMIT 200`, [id]),
      this.db.query(
        `SELECT i.id, CASE WHEN i.frame_id IS NOT NULL THEN 'frame' WHEN i.entrance_effect_id IS NOT NULL THEN 'entrance' ELSE 'badge' END AS kind, i.acquired_at AS "issuedAt", i.revoked_at AS "revokedAt", i.source_reference AS reference
         FROM inventory i WHERE i.user_id = $1 AND i.source = 'golden_glory' ORDER BY i.acquired_at, kind`, [id]),
    ]);
    return { user: u, ...showcase, records, rewards };
  }

  /** Compares collections, completions and rewards with the gift transactions they must come from. */
  @Get('check') @Perm('golden_glory.read')
  async check() {
    const problems = await this.db.query(
      `SELECT user_id AS "userId", problem FROM (
         SELECT DISTINCT t.receiver_id AS user_id, 'received a gift that is missing from the collection' AS problem FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id
           WHERE g.golden_glory_position IS NOT NULL AND t.status = 'completed' AND NOT EXISTS (SELECT 1 FROM golden_glory_collections c WHERE c.user_id = t.receiver_id AND c.gift_id = t.gift_id)
         UNION ALL SELECT c.user_id, 'a collected gift has no valid transaction' FROM golden_glory_collections c JOIN gift_transactions t ON t.id = c.gift_transaction_id WHERE t.status <> 'completed' OR t.receiver_id <> c.user_id OR t.gift_id <> c.gift_id
         UNION ALL SELECT user_id, 'ten gifts but not marked complete' FROM golden_glory_collections c GROUP BY user_id HAVING count(*) = 10 AND NOT EXISTS (SELECT 1 FROM golden_glory_completions d WHERE d.user_id = c.user_id)
         UNION ALL SELECT d.user_id, 'marked complete without ten gifts' FROM golden_glory_completions d WHERE (SELECT count(*) FROM golden_glory_collections c WHERE c.user_id = d.user_id) <> 10
         UNION ALL SELECT d.user_id, 'complete but the three rewards are not in the bag' FROM golden_glory_completions d WHERE (SELECT count(*) FROM inventory i WHERE i.user_id = d.user_id AND i.source = 'golden_glory' AND i.revoked_at IS NULL) <> 3
         UNION ALL SELECT DISTINCT i.user_id, 'has rewards without a complete collection' FROM inventory i WHERE i.source = 'golden_glory' AND i.revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM golden_glory_completions d WHERE d.user_id = i.user_id)
       ) x LIMIT 200`);
    return { checkedAt: new Date(), healthy: !problems.length, problems };
  }
}

@ApiTags('Admin: frames, entrances, badges and banners')
@Controller('v1/admin')
export class AdminContentController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get('decor/:kind') @Perm('content.read')
  decor(@Param('kind', { schema: storeKind }) kind: StoreKind) {
    const { table, column, type } = DECOR[kind];
    return this.db.query(
      `SELECT d.id, d.name, d.asset_url AS "assetUrl", d.animated, d.price_coins AS "priceCoins", d.duration_days AS "durationDays", CASE WHEN d.price_coins IS NULL THEN '[]' ELSE ${OFFERS} END AS offers, d.eligibility, d.min_level AS "minLevel", d.active, ${kind === 'entrances' ? 'd.animation_ms AS "animationMs",' : ''}
         ${type ? 'false' : `EXISTS (SELECT 1 FROM golden_glory_rewards r WHERE r.${column} = d.id)`} AS "goldenGloryReward",
         (SELECT count(*)::int FROM inventory i WHERE i.${column} = d.id AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())) AS owners
       FROM ${table} d WHERE ${ofKind(kind)} ORDER BY d.created_at DESC, d.id`);
  }

  @Post('decor/:kind') @Perm('content.manage', { confirm: true })
  addDecor(@Admin() a: AdminCtx, @Param('kind', { schema: storeKind }) kind: StoreKind, @Body({ schema: decor }) b: Decor) {
    return this.db.tx(async (tx) => {
      if (DECOR[kind].type && b.eligibility === 'golden_glory') throw conflict('golden_glory_fixed', 'Golden Glory gives one frame, one entrance and one badge.');
      const animated = await checkMedia(tx, b.assetUrl), entrance = kind === 'entrances', type = DECOR[kind].type;
      const id = (await tx.one(
        `INSERT INTO ${DECOR[kind].table} (name, asset_url, animated, price_coins, duration_days, eligibility, min_level, active, more_offers${entrance ? ', animation_ms' : ''}${type ? ', kind' : ''}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9${entrance ? ',$10' : ''}${type ? `,'${type}'` : ''}) RETURNING id`,
        [b.name, b.assetUrl, animated, b.priceCoins, b.durationDays, b.eligibility, b.minLevel, b.active, stored(b.moreOffers), ...(entrance ? [b.animationMs] : [])]))!.id as string;
      await audit(tx, a, 'decor.created', { type: kind, id }, { after: b });
      return { id };
    });
  }

  /** A change applies to later purchases; items people already own keep their end date. */
  @Put('decor/:kind/:id') @Perm('content.manage', { confirm: true }) @HttpCode(204)
  async editDecor(@Admin() a: AdminCtx, @Param('kind', { schema: storeKind }) kind: StoreKind, @Param('id', { schema: uuid }) id: string, @Body({ schema: decor }) b: Decor) {
    try {
      await this.db.tx(async (tx) => {
        const before = await tx.one(`SELECT d.* FROM ${DECOR[kind].table} d WHERE d.id = $1 AND ${ofKind(kind)} FOR UPDATE`, [id]);
        if (!before) throw notFound('Item');
        if (DECOR[kind].type && b.eligibility === 'golden_glory') throw conflict('golden_glory_fixed', 'Golden Glory gives one frame, one entrance and one badge.');
        const animated = await checkMedia(tx, b.assetUrl), entrance = kind === 'entrances';
        await tx.query(
          `UPDATE ${DECOR[kind].table} SET name = $2, asset_url = $3, animated = $4, price_coins = $5, duration_days = $6, eligibility = $7, min_level = $8, active = $9, more_offers = $10${entrance ? ', animation_ms = $11' : ''} WHERE id = $1`,
          [id, b.name, b.assetUrl, animated, b.priceCoins, b.durationDays, b.eligibility, b.minLevel, b.active, stored(b.moreOffers), ...(entrance ? [b.animationMs] : [])]);
        await audit(tx, a, 'decor.updated', { type: kind, id }, { before, after: b });
      });
    } catch (e) {
      if ((e as { constraint?: string }).constraint === 'golden_glory_reward') throw conflict('golden_glory_fixed', 'The Golden Glory rewards are permanent and not for sale. Only their name and artwork can change.');
      throw e;
    }
  }

  @Get('banners') @Perm('content.read')
  banners() {
    return this.db.query(
      `SELECT id, placement, title, image_url AS "imageUrl", destination, priority, active, starts_at AS "startsAt", ends_at AS "endsAt",
         CASE WHEN NOT active THEN 'off' WHEN ends_at <= now() THEN 'ended' WHEN starts_at > now() THEN 'scheduled' ELSE 'showing' END AS state FROM banners ORDER BY placement, priority DESC, created_at DESC`);
  }

  @Post('banners') @Perm('content.manage')
  addBanner(@Admin() a: AdminCtx, @Body({ schema: banner }) b: Banner) {
    return this.db.tx(async (tx) => {
      await checkMedia(tx, b.imageUrl);
      const id = (await tx.one('INSERT INTO banners (placement, title, image_url, destination, priority, active, starts_at, ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id', [b.placement, b.title, b.imageUrl, b.destination, b.priority, b.active, b.startsAt, b.endsAt]))!.id as string;
      await audit(tx, a, 'banner.created', { type: 'banner', id }, { after: b });
      return { id };
    });
  }

  @Put('banners/:id') @Perm('content.manage') @HttpCode(204)
  async editBanner(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: banner }) b: Banner) {
    await this.db.tx(async (tx) => {
      const before = await tx.one('SELECT * FROM banners WHERE id = $1 FOR UPDATE', [id]);
      if (!before) throw notFound('Banner');
      await checkMedia(tx, b.imageUrl);
      await tx.query('UPDATE banners SET placement = $2, title = $3, image_url = $4, destination = $5, priority = $6, active = $7, starts_at = $8, ends_at = $9 WHERE id = $1', [id, b.placement, b.title, b.imageUrl, b.destination, b.priority, b.active, b.startsAt, b.endsAt]);
      await audit(tx, a, 'banner.updated', { type: 'banner', id }, { before, after: b });
    });
  }
}
