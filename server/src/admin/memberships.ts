import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { eligibility, levelNumber, privileges, track, TRACKS, type Track } from '../membership/levels.js';
import { requestId } from '../content/gifts.js';
import { once } from '../ledger/ledger.js';
import { Memberships } from '../membership/memberships.js';
import { page, paged, reason, search } from '../money/shared.js';
import { audit } from './audit.js';

const uuid = z.uuid();
const coins = z.number().int().min(1).max(1e12);
const item = z.uuid().nullable();
const levelBody = z.object({
  name: z.string().trim().min(1).max(20), enabled: z.boolean(),
  /** A level without a price cannot be opened. */
  priceCoins: coins.nullable(), durationDays: z.number().int().min(1).max(3650),
  renewable: z.boolean(), renewalPriceCoins: coins.nullable(), renewalGraceDays: z.number().int().min(0).max(365),
  requiredSpend: z.number().int().min(0).max(1e12), requiresPrevious: z.boolean(),
  frameId: item, badgeId: item, entranceId: item, bubbleId: item.optional(), privileges, eligibility: eligibility.optional(), reason,
}).strict();
type LevelBody = z.output<typeof levelBody>;
const grant = z.object({ publicId: z.number().int().positive(), track, level: levelNumber, days: z.number().int().min(1).max(3650), reason, requestId }).strict();
const endBody = z.object({ reason }).strict();
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const PER_PAGE = 25;
const members = z.object({ q: search, track: track.optional(), level: levelNumber.optional(), state: z.enum(['active', 'ended', 'all']).default('active'), page: page.page });
const bags = z.object({
  q: search, kind: z.enum(['frame', 'entrance', 'badge', 'banner', 'bubble', 'name_tag', 'mic_wave', 'background']).optional(), state: z.enum(['active', 'expired', 'removed']).optional(),
  source: z.enum(['purchase', 'vip', 'svip', 'golden_glory', 'event', 'game', 'admin']).optional(), page: page.page,
});

@ApiTags('Admin: VIP and SVIP')
@Controller('v1/admin/memberships')
export class AdminMembershipsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Memberships) private readonly memberships: Memberships) {}

  /** All twenty levels, and the frames, badges and entrances that can be given with one. */
  @Get('levels') @Perm('membership.manage')
  async levels() {
    const read = (t: Track) => this.db.query(
      `SELECT l.level, l.name, l.enabled, l.price_coins AS "priceCoins", l.duration_days AS "durationDays", l.renewable, l.renewal_price_coins AS "renewalPriceCoins", l.renewal_grace_days AS "renewalGraceDays",
         l.required_spend AS "requiredSpend", l.requires_previous AS "requiresPrevious", l.frame_id AS "frameId", l.badge_id AS "badgeId", l.entrance_effect_id AS "entranceId", l.bubble_id AS "bubbleId", l.privileges${t === 'svip' ? ', l.eligibility' : ''}, l.updated_at AS "updatedAt",
         (SELECT count(*)::int FROM active_memberships x WHERE x.track = '${t}' AND x.level = l.level) AS members,
         (SELECT coalesce(-sum(e.amount), 0) FROM memberships m JOIN ledger_entries e ON e.transaction_id = m.ledger_transaction_id JOIN accounts a ON a.id = e.account_id WHERE m.${TRACKS[t].column} = l.level AND a.user_id = m.user_id) AS "coinsPaid"
       FROM ${TRACKS[t].table} l ORDER BY l.level`);
    const choices = (table: string, kind = '') => this.db.query(`SELECT id, name, asset_url AS "assetUrl", active FROM ${table} WHERE eligibility <> 'golden_glory' ${kind && `AND kind = '${kind}'`} ORDER BY active DESC, name, id`);
    const [vip, svip, frames, badges, entrances, bubbles] = await Promise.all([read('vip'), read('svip'), choices('frames'), choices('badges'), choices('entrance_effects'), choices('decorations', 'bubble')]);
    const full = (l: Record<string, any>) => ({ ...l, privileges: privileges.parse(l.privileges), ...(l.eligibility && { eligibility: eligibility.parse(l.eligibility) }) });
    return { vip: vip.map(full), svip: svip.map(full), frames, badges, entrances, bubbles };
  }

  /** Prices, length and items apply to later purchases; privileges apply at once to everybody who holds the level. */
  @Put('levels/:track/:level') @Perm('membership.manage', { confirm: true }) @HttpCode(204)
  async update(@Admin() a: AdminCtx, @Param('track', { schema: track }) t: Track, @Param('level', { schema: levelNumber }) level: number, @Body({ schema: levelBody }) b: LevelBody) {
    if (b.enabled && !b.priceCoins) throw bad('price_needed', 'Set a price before opening this level.');
    if (!b.renewable && b.renewalPriceCoins) throw bad('renewal_price', 'A level that cannot be renewed has no renewal price.');
    if (level === 1 && b.requiresPrevious) throw bad('first_level', 'Level 1 has no level before it.');
    if (t === 'vip' && b.eligibility) throw bad('vip_eligibility', 'Only SVIP levels have these conditions.');
    await this.db.tx(async (tx) => {
      const before = (await tx.one(`SELECT * FROM ${TRACKS[t].table} WHERE level = $1 FOR UPDATE`, [level]))!;
      await this.mayGive(tx, 'frames', b.frameId, before.frame_id);
      await this.mayGive(tx, 'badges', b.badgeId, before.badge_id);
      await this.mayGive(tx, 'entrance_effects', b.entranceId, before.entrance_effect_id);
      const bubble = b.bubbleId === undefined ? before.bubble_id : b.bubbleId;
      await this.mayGive(tx, 'decorations', bubble, before.bubble_id);
      await tx.query(
        `UPDATE ${TRACKS[t].table} SET name = $2, enabled = $3, price_coins = $4, duration_days = $5, renewable = $6, renewal_price_coins = $7, renewal_grace_days = $8, required_spend = $9, requires_previous = $10,
           frame_id = $11, badge_id = $12, entrance_effect_id = $13, privileges = $14, bubble_id = $15${t === 'svip' ? ', eligibility = $16' : ''} WHERE level = $1`,
        [level, b.name, b.enabled, b.priceCoins, b.durationDays, b.renewable, b.renewalPriceCoins, b.renewalGraceDays, b.requiredSpend, b.requiresPrevious, b.frameId, b.badgeId, b.entranceId, b.privileges, bubble, ...(t === 'svip' ? [b.eligibility ?? eligibility.parse({})] : [])]);
      const { reason: why, ...after } = b;
      await audit(tx, a, 'membership.level_changed', { type: t, id: String(level) }, { before, after }, why);
    });
  }
  /** An item switched off later may stay on the level it is already on. */
  private async mayGive(tx: Sql, table: 'frames' | 'badges' | 'entrance_effects' | 'decorations', id: string | null, now: string | null) {
    if (!id || id === now) return;
    const d = await tx.one(`SELECT active, eligibility FROM ${table} WHERE id = $1${table === 'decorations' ? ` AND kind = 'bubble'` : ''}`, [id]);
    if (!d) throw notFound('Item');
    if (d.eligibility === 'golden_glory') throw conflict('golden_glory_fixed', 'Golden Glory items are only for a complete collection.');
    if (!d.active) throw conflict('item_off', 'This item is switched off.');
  }

  /** Gives a person a level for some days. No coins move, and the reason stays with the membership. */
  @Post('grants') @Perm('membership.manage', { confirm: true }) @HttpCode(200)
  give(@Admin() a: AdminCtx, @Body({ schema: grant }) b: z.output<typeof grant>) {
    return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, `membership_grant:${b.publicId}:${b.track}:${b.level}:${b.days}`, async () => {
      const u = await tx.one(`SELECT id FROM users WHERE public_id = $1 AND status <> 'deleted'`, [b.publicId]);
      if (!u) throw notFound('User');
      const given = await this.memberships.grant(tx, a.id, u.id, b.track, b.level, b.days, b.reason);
      await audit(tx, a, 'membership.given', { type: 'user', id: u.id }, { track: b.track, level: b.level, days: b.days, membershipId: given.membershipId }, b.reason);
      return given;
    }));
  }

  /** Ends a given period now. A paid one runs until its end. */
  @Post('grants/:id/end') @Perm('membership.manage', { confirm: true }) @HttpCode(204)
  async end(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: endBody }) b: z.output<typeof endBody>) {
    await this.db.tx(async (tx) => {
      const m = await this.memberships.endGrant(tx, id);
      await audit(tx, a, 'membership.ended', { type: 'user', id: m.userId }, { track: m.track, level: m.level, membershipId: id }, b.reason);
    });
  }

  /** Paid and given periods, newest first. */
  @Get('members') @Perm('membership.manage')
  async members(@Query({ schema: members }) q: z.output<typeof members>) {
    return paged(await this.db.query(
      `SELECT m.id, u.id AS "userId", u.public_id AS "publicId", u.username, p.display_name AS "displayName", CASE WHEN m.vip_level IS NULL THEN 'svip' ELSE 'vip' END AS track, coalesce(m.vip_level, m.svip_level) AS level,
         m.starts_at AS "startsAt", m.ends_at AS "endsAt", m.created_at AS "boughtAt", m.ledger_transaction_id AS "transactionId", (SELECT g.email FROM admin_accounts g WHERE g.id = m.granted_by) AS "givenBy", m.grant_reason AS "givenBecause", CASE WHEN m.ends_at <= now() THEN 'ended' WHEN m.starts_at > now() THEN 'next' ELSE 'active' END AS state,
         (SELECT -e.amount FROM ledger_entries e JOIN accounts a ON a.id = e.account_id WHERE e.transaction_id = m.ledger_transaction_id AND a.user_id = m.user_id) AS "coins", count(*) OVER ()::int AS total
       FROM memberships m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id
       WHERE ($1 = '' OR u.public_id::text = $1 OR u.username::text ILIKE $2 OR p.display_name ILIKE $2) AND ($3::text IS NULL OR (m.vip_level IS NULL) = ($3 = 'svip')) AND ($4::int IS NULL OR coalesce(m.vip_level, m.svip_level) = $4)
         AND CASE $5 WHEN 'active' THEN m.ends_at > now() WHEN 'ended' THEN m.ends_at <= now() ELSE true END
       ORDER BY m.created_at DESC, m.id LIMIT ${PER_PAGE} OFFSET $6`, [q.q, like(q.q), q.track ?? null, q.level ?? null, q.state, (q.page - 1) * PER_PAGE]), q.page);
  }
}

/** SQL: one row of inventory i with its item, for lists. */
const OWNED = `i.id, x.kind, x.item_id AS "itemId", x.name, x.asset_url AS "assetUrl", i.source, i.source_reference AS reference, i.equipped, i.acquired_at AS "acquiredAt", i.expires_at AS "expiresAt", i.revoked_at AS "revokedAt", STATE AS state`
  .replace('STATE', `CASE WHEN i.revoked_at IS NOT NULL THEN 'removed' WHEN i.expires_at <= now() THEN 'expired' ELSE 'active' END`);
const OWNED_FROM = `inventory i JOIN LATERAL (
  SELECT 'frame' AS kind, id AS item_id, name, asset_url FROM frames WHERE id = i.frame_id
  UNION ALL SELECT 'entrance', id, name, asset_url FROM entrance_effects WHERE id = i.entrance_effect_id
  UNION ALL SELECT 'badge', id, name, asset_url FROM badges WHERE id = i.badge_id
  UNION ALL SELECT 'banner', id, title, image_url FROM banners WHERE id = i.banner_id
  UNION ALL SELECT kind, id, name, asset_url FROM decorations WHERE id = i.decoration_id) x ON true`;
/** SQL: the frame, entrance or badge a purchase recorded in the ledger was for. */
const BOUGHT = `CASE t.detail->>'kind' WHEN 'frames' THEN (SELECT name FROM frames WHERE id::text = t.detail->>'itemId') WHEN 'entrances' THEN (SELECT name FROM entrance_effects WHERE id::text = t.detail->>'itemId')
  WHEN 'badges' THEN (SELECT name FROM badges WHERE id::text = t.detail->>'itemId') ELSE (SELECT name FROM decorations WHERE id::text = t.detail->>'itemId') END`;

/** Read only: what people own comes from purchases, memberships, collections and prizes. An administrator can give a membership (above), never a single item. */
@ApiTags('Admin: bags')
@Controller('v1/admin/inventory')
export class AdminBagsController {
  constructor(@Inject(Db) private readonly db: Db) {}

  @Get() @Perm('inventory.read')
  async list(@Query({ schema: bags }) q: z.output<typeof bags>) {
    return paged(await this.db.query(
      `SELECT * FROM (SELECT ${OWNED}, u.id AS "userId", u.public_id AS "publicId", u.username, p.display_name AS "displayName", count(*) OVER ()::int AS total FROM ${OWNED_FROM} JOIN users u ON u.id = i.user_id JOIN profiles p ON p.user_id = u.id
         WHERE ($1 = '' OR u.public_id::text = $1 OR u.username::text ILIKE $2 OR p.display_name ILIKE $2 OR x.name ILIKE $2) AND ($3::text IS NULL OR x.kind = $3) AND ($5::text IS NULL OR i.source = $5)
           AND CASE $4::text WHEN 'removed' THEN i.revoked_at IS NOT NULL WHEN 'expired' THEN i.revoked_at IS NULL AND i.expires_at <= now() WHEN 'active' THEN i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now()) ELSE true END) y
       ORDER BY "acquiredAt" DESC, id LIMIT ${PER_PAGE} OFFSET $6`, [q.q, like(q.q), q.kind ?? null, q.state ?? null, q.source ?? null, (q.page - 1) * PER_PAGE]), q.page);
  }

  /** Compares bags and memberships with the payments and records they must come from. */
  @Get('check') @Perm('inventory.read')
  async check() {
    const problems = await this.db.query(
      `SELECT x.user_id AS "userId", u.username, x.problem, x.reference FROM (
         SELECT i.user_id, 'an item marked as bought has no payment' AS problem, i.id::text AS reference FROM inventory i WHERE i.source = 'purchase'
           AND NOT EXISTS (SELECT 1 FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id JOIN accounts a ON a.id = e.account_id
             WHERE t.id::text = i.source_reference AND t.type = 'item_purchase' AND a.user_id = i.user_id AND e.amount < 0 AND t.detail->>'itemId' = coalesce(i.frame_id, i.entrance_effect_id, i.badge_id, i.decoration_id)::text)
         UNION ALL SELECT a.user_id, 'an item was paid for but is not in the bag', t.id::text FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id JOIN accounts a ON a.id = e.account_id
           WHERE t.type = 'item_purchase' AND a.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ledger_transactions r WHERE r.reverses = t.id)
             AND NOT EXISTS (SELECT 1 FROM inventory i WHERE i.user_id = a.user_id AND i.source = 'purchase' AND coalesce(i.frame_id, i.entrance_effect_id, i.badge_id, i.decoration_id)::text = t.detail->>'itemId')
         UNION ALL SELECT m.user_id, 'a membership has no matching payment', m.id::text FROM memberships m
           WHERE m.granted_by IS NULL AND NOT EXISTS (SELECT 1 FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id JOIN accounts a ON a.id = e.account_id
             WHERE t.id = m.ledger_transaction_id AND t.type = 'membership' AND a.user_id = m.user_id AND e.amount < 0)
         UNION ALL SELECT a.user_id, 'a membership was paid for but not given', t.id::text FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id JOIN accounts a ON a.id = e.account_id
           WHERE t.type = 'membership' AND a.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ledger_transactions r WHERE r.reverses = t.id) AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.ledger_transaction_id = t.id)
         UNION ALL SELECT i.user_id, 'an item outlasts the membership it came with', i.id::text FROM inventory i LEFT JOIN memberships m ON m.id::text = i.source_reference
           WHERE i.source IN ('vip', 'svip') AND i.revoked_at IS NULL AND (m.id IS NULL OR i.expires_at IS NULL OR i.expires_at > m.ends_at)
       ) x JOIN users u ON u.id = x.user_id LIMIT 200`);
    return { checkedAt: new Date(), healthy: !problems.length, problems };
  }

  /** One person's bag, memberships, and every payment for either. */
  @Get('users/:id') @Perm('inventory.read')
  async person(@Param('id', { schema: uuid }) id: string) {
    const user = await this.db.one('SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName", (SELECT count(*)::int FROM golden_glory_collections g WHERE g.user_id = u.id) AS "goldenGloryGifts" FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1', [id]);
    if (!user) throw notFound('User');
    const [items, memberships, payments] = await Promise.all([
      this.db.query(`SELECT ${OWNED} FROM ${OWNED_FROM} WHERE i.user_id = $1 ORDER BY i.acquired_at DESC, i.id LIMIT 500`, [id]),
      this.db.query(
        `SELECT id, CASE WHEN vip_level IS NULL THEN 'svip' ELSE 'vip' END AS track, coalesce(vip_level, svip_level) AS level, starts_at AS "startsAt", ends_at AS "endsAt", ledger_transaction_id AS "transactionId",
           CASE WHEN ends_at <= now() THEN 'ended' WHEN starts_at > now() THEN 'next' ELSE 'active' END AS state FROM memberships WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 200`, [id]),
      this.db.query(
        `SELECT t.id, t.type, -e.amount AS coins, t.created_at AS "createdAt", coalesce(${BOUGHT}, upper(t.detail->>'track') || ' ' || (t.detail->>'level')) AS name, (t.detail->>'days')::int AS days, EXISTS (SELECT 1 FROM ledger_transactions r WHERE r.reverses = t.id) AS reversed
         FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id = t.id JOIN accounts a ON a.id = e.account_id
         WHERE a.user_id = $1 AND a.kind = 'purchased_coins' AND t.type IN ('item_purchase', 'membership') ORDER BY t.created_at DESC, t.id LIMIT 200`, [id]),
    ]);
    return { user, items, memberships, payments };
  }
}
