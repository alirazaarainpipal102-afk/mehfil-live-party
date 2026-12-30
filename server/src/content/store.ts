import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { once, post } from '../ledger/ledger.js';
import { requestId } from './gifts.js';

/** Frames, entrance effects and badges share one shape. Values are fixed here and safe to place in SQL. */
export const DECOR = { frames: { table: 'frames', column: 'frame_id' }, entrances: { table: 'entrance_effects', column: 'entrance_effect_id' }, badges: { table: 'badges', column: 'badge_id' } } as const;
export const decorKind = z.enum(['frames', 'entrances', 'badges']);
export type DecorKind = z.output<typeof decorKind>;
export const PLACEMENTS = ['home', 'event', 'profile', 'promotion', 'vip', 'svip', 'golden_glory'] as const;

/** SQL: user $1 may buy item d. Event items are only ever given, never sold. */
const ELIGIBLE = `CASE d.eligibility WHEN 'all' THEN true
  WHEN 'vip' THEN EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = $1 AND m.vip_level >= greatest(d.min_level, 1) AND now() BETWEEN m.starts_at AND m.ends_at)
  WHEN 'svip' THEN EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = $1 AND m.svip_level >= greatest(d.min_level, 1) AND now() BETWEEN m.starts_at AND m.ends_at)
  WHEN 'golden_glory' THEN EXISTS (SELECT 1 FROM golden_glory_completions c WHERE c.user_id = $1) ELSE false END`;
const buyBody = z.object({ priceCoins: z.number().int().positive(), requestId });
const equipBody = z.object({ equipped: z.boolean() });
const bannerQuery = z.object({ placement: z.enum(PLACEMENTS) });
const uuid = z.uuid();
/** One change to a person's items and memberships at a time. */
export const lockBag = (tx: Sql, userId: string) => tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('bag:' || $1::text, 0))`, [userId]);

@ApiTags('Store and bag') @ApiBearerAuth()
@Controller('v1')
export class StoreController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Items for sale. `eligible` is false when the person lacks the VIP, SVIP or Golden Glory status an item needs. */
  @Get('store/:kind') @UserOnly()
  list(@Me() me: UserCtx, @Param('kind', { schema: decorKind }) kind: DecorKind) {
    return this.db.query(
      `SELECT d.id, d.name, d.asset_url AS "assetUrl", d.animated, ${kind === 'entrances' ? 'd.animation_ms AS "animationMs",' : ''} d.price_coins AS "priceCoins", d.duration_days AS "durationDays", d.eligibility, d.min_level AS "minLevel", ${ELIGIBLE} AS eligible
       FROM ${DECOR[kind].table} d WHERE d.active AND d.price_coins IS NOT NULL AND d.eligibility <> 'event' ORDER BY d.price_coins, d.id`, [me.id]);
  }

  /** Buying an item with a time limit again adds to the time left. */
  @Post('store/:kind/:id/buy') @UserOnly() @HttpCode(200)
  buy(@Me() me: UserCtx, @Param('kind', { schema: decorKind }) kind: DecorKind, @Param('id', { schema: uuid }) id: string, @Body({ schema: buyBody }) b: z.output<typeof buyBody>) {
    const { table, column } = DECOR[kind];
    return this.db.tx((tx) => once(tx, `user:${me.id}`, b.requestId, `buy:${kind}:${id}`, async () => {
      await lockBag(tx, me.id);
      const d = await tx.one(`SELECT d.price_coins, d.duration_days, ${ELIGIBLE} AS eligible FROM ${table} d WHERE d.id = $2 AND d.active AND d.price_coins IS NOT NULL AND d.eligibility <> 'event'`, [me.id, id]);
      if (!d) throw notFound('Item');
      if (!d.eligible) throw forbidden('not_eligible', 'This item needs a VIP, SVIP or Golden Glory status you do not have.');
      if (d.price_coins !== b.priceCoins) throw conflict('price_changed', 'The price of this item has changed. Please check it again.');
      const own = await tx.one(
        `SELECT id, expires_at FROM inventory WHERE user_id = $1 AND ${column} = $2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()) ORDER BY expires_at DESC NULLS FIRST LIMIT 1`, [me.id, id]);
      if (own && !own.expires_at) throw conflict('already_owned', 'You already own this item.');
      const ledgerId = await post(tx, {
        type: 'item_purchase', reference: `item:${me.id}:${b.requestId}`, detail: { kind, itemId: id, days: d.duration_days },
        entries: [{ user: me.id, account: 'purchased_coins', amount: -d.price_coins }, { account: 'sys_coins_spent', amount: d.price_coins }],
      });
      const item = own
        ? await tx.one(`UPDATE inventory SET expires_at = CASE WHEN $2::int IS NULL THEN NULL ELSE expires_at + make_interval(days => $2) END WHERE id = $1 RETURNING id, expires_at`, [own.id, d.duration_days])
        : await tx.one(`INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at) VALUES ($1, $2, 'purchase', $3, now() + make_interval(days => $4::int)) RETURNING id, expires_at`, [me.id, id, ledgerId, d.duration_days]);
      return { inventoryId: item!.id as string, expiresAt: item!.expires_at as Date | null };
    }));
  }

  /** Everything the person owns, with expired items marked. */
  @Get('me/bag') @UserOnly()
  bag(@Me() me: UserCtx) {
    return this.db.query(
      `SELECT i.id, x.kind, x.id AS "itemId", x.name, x.asset_url AS "assetUrl", x.animated, x.animation_ms AS "animationMs", i.source, i.acquired_at AS "acquiredAt", i.expires_at AS "expiresAt",
         coalesce(i.expires_at <= now(), false) AS expired, i.equipped AND (i.expires_at IS NULL OR i.expires_at > now()) AS equipped
       FROM inventory i JOIN LATERAL (
         SELECT 'frames' AS kind, id, name, asset_url, animated, NULL::int AS animation_ms FROM frames WHERE id = i.frame_id
         UNION ALL SELECT 'entrances', id, name, asset_url, animated, animation_ms FROM entrance_effects WHERE id = i.entrance_effect_id
         UNION ALL SELECT 'badges', id, name, asset_url, animated, NULL FROM badges WHERE id = i.badge_id) x ON true
       WHERE i.user_id = $1 AND i.revoked_at IS NULL ORDER BY i.acquired_at DESC, i.id LIMIT 500`, [me.id]);
  }

  /** One frame and one entrance can be worn at a time; badges can be worn together. */
  @Post('me/bag/:id') @UserOnly() @HttpCode(204)
  async equip(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: equipBody }) b: z.output<typeof equipBody>) {
    await this.db.tx(async (tx) => {
      await lockBag(tx, me.id);
      const i = await tx.one(`SELECT frame_id, entrance_effect_id, coalesce(expires_at <= now(), false) AS expired FROM inventory WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND banner_id IS NULL`, [id, me.id]);
      if (!i) throw notFound('Item');
      if (b.equipped && i.expired) throw conflict('item_expired', 'This item has expired.');
      const slot = i.frame_id ? 'frame_id' : i.entrance_effect_id ? 'entrance_effect_id' : null;
      if (b.equipped && slot) await tx.query(`UPDATE inventory SET equipped = false WHERE user_id = $1 AND ${slot} IS NOT NULL AND equipped`, [me.id]);
      await tx.query('UPDATE inventory SET equipped = $2 WHERE id = $1', [id, b.equipped]);
    });
  }

  @Get('banners') @UserOnly()
  banners(@Query({ schema: bannerQuery }) q: z.output<typeof bannerQuery>) {
    return this.db.query(
      `SELECT id, title, image_url AS "imageUrl", destination FROM banners WHERE active AND placement = $1 AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) ORDER BY priority DESC, created_at DESC LIMIT 20`, [q.placement]);
  }
}
