import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { once, post } from '../ledger/ledger.js';
import { Live } from '../rooms/live.js';
import { requestId } from './gifts.js';
import { ITEM_OF_ROW } from './item.js';

/** Frames, entrance effects, badges and the five kinds of decoration share one shape. Values are fixed here and safe to place in SQL. */
export const DECOR = {
  frames: { table: 'frames', column: 'frame_id', type: null }, entrances: { table: 'entrance_effects', column: 'entrance_effect_id', type: null }, badges: { table: 'badges', column: 'badge_id', type: null },
  bubbles: { table: 'decorations', column: 'decoration_id', type: 'bubble' }, banners: { table: 'decorations', column: 'decoration_id', type: 'banner' }, name_tags: { table: 'decorations', column: 'decoration_id', type: 'name_tag' },
  mic_waves: { table: 'decorations', column: 'decoration_id', type: 'mic_wave' }, backgrounds: { table: 'decorations', column: 'decoration_id', type: 'background' },
} as const;
/** Everything the store sells. Gifts are not in it: they are only in the gift drawer of a room. */
export const storeKind = z.enum(['frames', 'entrances', 'badges', 'bubbles', 'banners', 'name_tags', 'mic_waves', 'backgrounds']);
export type StoreKind = z.output<typeof storeKind>;
/** SQL: only rows d of this kind. */
export const ofKind = (kind: StoreKind) => (DECOR[kind].type ? `d.kind = '${DECOR[kind].type}'` : 'true');
/** SQL: every offer of item d, as [{days, priceCoins}]; days is null for ever. */
export const OFFERS = `(SELECT jsonb_agg(jsonb_build_object('days', o.v->'days', 'priceCoins', o.v->'coins') ORDER BY (o.v->>'days')::int NULLS LAST, (o.v->>'coins')::bigint)
  FROM jsonb_array_elements(jsonb_build_array(jsonb_build_object('days', d.duration_days, 'coins', d.price_coins)) || d.more_offers) AS o(v))`;
/** What prizes and event rewards may be. */
export const decorKind = z.enum(['frames', 'entrances', 'badges']);
export type DecorKind = z.output<typeof decorKind>;
export const PLACEMENTS = ['home', 'event', 'profile', 'promotion', 'vip', 'svip', 'golden_glory'] as const;

/** SQL: user $1 may buy item d. Event items are only ever given, never sold. */
const ELIGIBLE = `CASE d.eligibility WHEN 'all' THEN true
  WHEN 'vip' THEN EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = $1 AND m.vip_level >= greatest(d.min_level, 1) AND now() BETWEEN m.starts_at AND m.ends_at)
  WHEN 'svip' THEN EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = $1 AND m.svip_level >= greatest(d.min_level, 1) AND now() BETWEEN m.starts_at AND m.ends_at)
  WHEN 'golden_glory' THEN EXISTS (SELECT 1 FROM golden_glory_completions c WHERE c.user_id = $1) ELSE false END`;
const buyBody = z.object({
  priceCoins: z.number().int().positive(), requestId,
  /** Which offer: its days, or null for ever. Left out: the item's first offer. */
  days: z.number().int().positive().nullable().optional(),
});
const equipBody = z.object({ equipped: z.boolean() });
const bannerQuery = z.object({ placement: z.enum(PLACEMENTS) });
const uuid = z.uuid();
/** One change to a person's items and memberships at a time. */
export const lockBag = (tx: Sql, userId: string) => tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('bag:' || $1::text, 0))`, [userId]);

@ApiTags('Store and bag') @ApiBearerAuth()
@Controller('v1')
export class StoreController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live) {}

  /** Items for sale. `eligible` is false when the person lacks the VIP, SVIP or Golden Glory status an item needs. */
  @Get('store/:kind') @UserOnly()
  list(@Me() me: UserCtx, @Param('kind', { schema: storeKind }) kind: StoreKind) {
    return this.db.query(
      `SELECT d.id, d.name, d.asset_url AS "assetUrl", d.animated, ${kind === 'entrances' ? 'd.animation_ms AS "animationMs",' : ''} d.price_coins AS "priceCoins", d.duration_days AS "durationDays", ${OFFERS} AS offers, d.eligibility, d.min_level AS "minLevel", ${ELIGIBLE} AS eligible
       FROM ${DECOR[kind].table} d WHERE d.active AND d.price_coins IS NOT NULL AND d.eligibility <> 'event' AND ${ofKind(kind)} ORDER BY d.price_coins, d.id`, [me.id]);
  }

  /** Buying an item with a time limit again adds to the time left. */
  @Post('store/:kind/:id/buy') @UserOnly() @HttpCode(200)
  buy(@Me() me: UserCtx, @Param('kind', { schema: storeKind }) kind: StoreKind, @Param('id', { schema: uuid }) id: string, @Body({ schema: buyBody }) b: z.output<typeof buyBody>) {
    const { table, column, type } = DECOR[kind];
    return this.db.tx((tx) => once(tx, `user:${me.id}`, b.requestId, `buy:${kind}:${id}${b.days === undefined ? '' : `:${b.days}`}`, async () => {
      await lockBag(tx, me.id);
      const d = await tx.one(`SELECT d.price_coins, d.duration_days, ${OFFERS} AS offers, ${ELIGIBLE} AS eligible FROM ${table} d WHERE d.id = $2 AND d.active AND d.price_coins IS NOT NULL AND d.eligibility <> 'event' AND ${ofKind(kind)}`, [me.id, id]);
      if (!d) throw notFound('Item');
      if (!d.eligible) throw forbidden('not_eligible', 'This item needs a VIP, SVIP or Golden Glory status you do not have.');
      const offer = b.days === undefined ? { days: d.duration_days as number | null, priceCoins: d.price_coins as number } : (d.offers as { days: number | null; priceCoins: number }[]).find((o) => o.days === b.days);
      if (!offer) throw conflict('offer_gone', 'This item is no longer sold for this time. Please check it again.');
      if (offer.priceCoins !== b.priceCoins) throw conflict('price_changed', 'The price of this item has changed. Please check it again.');
      const own = await tx.one(
        `SELECT id, expires_at FROM inventory WHERE user_id = $1 AND ${column} = $2 AND source NOT IN ('vip', 'svip') AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()) ORDER BY expires_at DESC NULLS FIRST LIMIT 1`, [me.id, id]);
      if (own && !own.expires_at) throw conflict('already_owned', 'You already own this item.');
      const ledgerId = await post(tx, {
        type: 'item_purchase', reference: `item:${me.id}:${b.requestId}`, detail: { kind, itemId: id, days: offer.days },
        entries: [{ user: me.id, account: 'purchased_coins', amount: -offer.priceCoins }, { account: 'sys_coins_spent', amount: offer.priceCoins }],
      });
      const item = own
        ? await tx.one(`UPDATE inventory SET expires_at = CASE WHEN $2::int IS NULL THEN NULL ELSE expires_at + make_interval(days => $2) END WHERE id = $1 RETURNING id, expires_at`, [own.id, offer.days])
        : await tx.one(`INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at${type ? ', decoration_kind' : ''}) VALUES ($1, $2, 'purchase', $3, now() + make_interval(days => $4::int)${type ? `, '${type}'` : ''}) RETURNING id, expires_at`, [me.id, id, ledgerId, offer.days]);
      return { inventoryId: item!.id as string, expiresAt: item!.expires_at as Date | null };
    }));
  }

  /** Everything the person owns, with expired items marked. */
  @Get('me/bag') @UserOnly()
  bag(@Me() me: UserCtx) {
    return this.db.query(
      `SELECT i.id, x.kind, x.id AS "itemId", x.name, x.asset_url AS "assetUrl", x.animated, x.animation_ms AS "animationMs", i.source, i.acquired_at AS "acquiredAt", i.expires_at AS "expiresAt",
         coalesce(i.expires_at <= now(), false) AS expired, i.equipped AND (i.expires_at IS NULL OR i.expires_at > now()) AS equipped
       FROM inventory i JOIN ${ITEM_OF_ROW} x ON true
       WHERE i.user_id = $1 AND i.revoked_at IS NULL ORDER BY i.acquired_at DESC, i.id LIMIT 500`, [me.id]);
  }

  /** One frame, one entrance and one of each kind of decoration can be used at a time; badges can be worn together. */
  @Post('me/bag/:id') @UserOnly() @HttpCode(204)
  async equip(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: equipBody }) b: z.output<typeof equipBody>) {
    const rooms = await this.db.tx(async (tx) => {
      await lockBag(tx, me.id);
      const i = await tx.one(`SELECT frame_id, entrance_effect_id, decoration_kind, coalesce(expires_at <= now(), false) AS expired FROM inventory WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL AND banner_id IS NULL`, [id, me.id]);
      if (!i) throw notFound('Item');
      if (b.equipped && i.expired) throw conflict('item_expired', 'This item has expired.');
      const slot = i.frame_id ? 'frame_id IS NOT NULL' : i.entrance_effect_id ? 'entrance_effect_id IS NOT NULL' : i.decoration_kind ? `decoration_kind = '${i.decoration_kind}'` : null;
      if (b.equipped && slot) await tx.query(`UPDATE inventory SET equipped = false WHERE user_id = $1 AND ${slot} AND equipped`, [me.id]);
      await tx.query('UPDATE inventory SET equipped = $2 WHERE id = $1', [id, b.equipped]);
      return tx.query(`SELECT room_id AS id FROM room_visits WHERE user_id = $1 AND left_at IS NULL UNION SELECT id FROM rooms WHERE owner_id = $1 AND status = 'live'`, [me.id]);
    });
    // The room where I am shows the change at once, and so does my own room when it is its background.
    await this.live.publish(rooms.map((r) => ({ roomId: r.id as string, refresh: true as const })));
  }

  @Get('banners') @UserOnly()
  banners(@Query({ schema: bannerQuery }) q: z.output<typeof bannerQuery>) {
    return this.db.query(
      `SELECT id, title, image_url AS "imageUrl", destination FROM banners WHERE active AND placement = $1 AND (starts_at IS NULL OR starts_at <= now()) AND (ends_at IS NULL OR ends_at > now()) ORDER BY priority DESC, created_at DESC LIMIT 20`, [q.placement]);
  }
}
