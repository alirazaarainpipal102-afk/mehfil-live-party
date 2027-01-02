import { Body, Controller, Get, HttpCode, Inject, Injectable, Param, Post, Put, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { requestId } from '../content/gifts.js';
import { lockBag } from '../content/store.js';
import { once, post } from '../ledger/ledger.js';
import { notify } from '../notifications/notify.js';
import { eligibility, HAS, ITEM, LEVEL, levelNumber, privileges, track, TRACKS, type Track } from './levels.js';

const buyBody = z.object({
  /** The price the person saw. If it changed meanwhile, nothing is charged. */
  priceCoins: z.number().int().positive(),
  requestId,
});
const hideBody = z.object({ on: z.boolean() });
type Need = { need: 'coins_spent'; coins: number } | { need: 'previous_level' | 'vip_level'; level: number } | { need: 'golden_glory' };

@Injectable()
export class Memberships {
  constructor(@Inject(Db) private readonly db: Db) {}

  /**
   * Every level on sale, seen by one person. `state`: `open` to join, `renew` to extend (or come back within the grace days),
   * `owned` when it cannot be extended before it ends, `lower` below the level the person holds, `locked` when `missing` is not empty.
   */
  async offers(sql: Sql, userId: string, t: Track, only?: number) {
    const { table, column } = TRACKS[t], svip = t === 'svip';
    const rows = await sql.query(
      `SELECT l.level, l.name, l.price_coins, l.renewal_price_coins, l.renewable, l.duration_days, l.required_spend, l.requires_previous, l.privileges, ${svip ? 'l.eligibility' : `'{}'::jsonb AS eligibility`},
         ${ITEM('frames', 'l.frame_id')} AS frame, ${ITEM('badges', 'l.badge_id')} AS badge, ${ITEM('entrance_effects', 'l.entrance_effect_id')} AS entrance, ${ITEM('decorations', 'l.bubble_id')} AS bubble,
         me.held, me.vip, me.spent, me.glory, coalesce(last.ends_at > now(), false) AS active, coalesce(last.ends_at + make_interval(days => l.renewal_grace_days) > now(), false) AS returning, last.ends_at
       FROM ${table} l CROSS JOIN (SELECT ${LEVEL(t, '$1')} AS held, ${LEVEL('vip', '$1')} AS vip, coins_spent($1) AS spent, EXISTS (SELECT 1 FROM golden_glory_completions g WHERE g.user_id = $1) AS glory) me
         LEFT JOIN LATERAL (SELECT max(m.ends_at) AS ends_at FROM memberships m WHERE m.user_id = $1 AND m.${column} = l.level) last ON true
       WHERE l.enabled AND ($2::int IS NULL OR l.level = $2) ORDER BY l.level`, [userId, only ?? null]);
    return rows.map((l) => {
      const e = eligibility.parse(l.eligibility), renewing = l.renewable && l.returning && l.level >= l.held;
      const missing: Need[] = [];
      // Requirements are for joining a level; a member who renews keeps the place.
      if (!renewing && !l.active) {
        if (l.spent < l.required_spend) missing.push({ need: 'coins_spent', coins: l.required_spend });
        if (l.requires_previous && l.held < l.level - 1) missing.push({ need: 'previous_level', level: l.level - 1 });
        if (l.vip < e.minVipLevel) missing.push({ need: 'vip_level', level: e.minVipLevel });
        if (e.goldenGlory && !l.glory) missing.push({ need: 'golden_glory' });
      }
      const state = l.level < l.held ? 'lower' : renewing ? 'renew' : l.active ? 'owned' : missing.length ? 'locked' : 'open';
      return {
        level: l.level as number, name: l.name as string, state, priceCoins: (renewing ? l.renewal_price_coins ?? l.price_coins : l.price_coins) as number, regularPriceCoins: l.price_coins as number,
        durationDays: l.duration_days as number, endsAt: (l.active ? l.ends_at : null) as Date | null, privileges: privileges.parse(l.privileges), frame: l.frame, badge: l.badge, entrance: l.entrance, bubble: l.bubble,
        requirements: { coinsSpent: l.required_spend as number, previousLevel: l.requires_previous as boolean, ...e }, missing,
      };
    });
  }

  /** The highest level the person holds now, also when it is no longer on sale. */
  private async held(userId: string, t: Track) {
    return (await this.db.one(
      `SELECT x.level, l.name, l.privileges, (SELECT max(m.ends_at) FROM memberships m WHERE m.user_id = $1 AND m.${TRACKS[t].column} = x.level) AS "endsAt"
       FROM active_memberships x JOIN ${TRACKS[t].table} l ON l.level = x.level WHERE x.user_id = $1 AND x.track = '${t}' ORDER BY x.level DESC LIMIT 1`, [userId])) ?? null;
  }

  async overview(userId: string) {
    const [vip, svip, vipLevels, svipLevels, me, art] = await Promise.all([
      this.held(userId, 'vip'), this.held(userId, 'svip'), this.offers(this.db, userId, 'vip'), this.offers(this.db, userId, 'svip'), this.db.one('SELECT coins_spent($1) AS spent, (SELECT hidden_entry FROM profiles WHERE user_id = $1) AS hidden', [userId]),
      this.db.query(`SELECT key, '/v1/media/' || media_id AS url FROM builtin_artwork WHERE key LIKE 'emblem_%'`)]);
    /** The moving emblems of levels 1 to 10, also of levels that are not on sale. */
    const emblems = (t: Track) => Array.from({ length: 10 }, (_, i) => (art.find((a) => a.key === `emblem_${t}_${i + 1}`)?.url ?? '') as string);
    const own = (h: typeof vip) => h && { ...h, privileges: privileges.parse(h.privileges) };
    return { coinsSpent: me!.spent as number, hiddenEntry: me!.hidden as boolean, vip: { mine: own(vip), levels: vipLevels, emblems: emblems('vip') }, svip: { mine: own(svip), levels: svipLevels, emblems: emblems('svip') } };
  }

  /**
   * A higher level starts now at its full price; time left on a lower level keeps running beside it. The same level again
   * is added to the end of the time already paid.
   */
  buy(userId: string, t: Track, level: number, b: z.output<typeof buyBody>) {
    const { column, label } = TRACKS[t];
    return this.db.tx((tx) => once(tx, `user:${userId}`, b.requestId, `membership:${t}:${level}`, async () => {
      await lockBag(tx, userId);
      const [o] = await this.offers(tx, userId, t, level);
      if (!o) throw notFound('Level');
      if (o.state === 'lower') throw conflict('lower_level', `You already have a higher ${label} level.`);
      if (o.state === 'owned') throw conflict('not_renewable', 'This level can be bought again after it ends.');
      if (o.state === 'locked') throw forbidden('not_eligible', 'You do not meet the conditions of this level yet.');
      if (o.priceCoins !== b.priceCoins) throw conflict('price_changed', 'The price of this level has changed. Please check it again.');
      const ledgerId = await post(tx, {
        type: 'membership', reference: `membership:${userId}:${b.requestId}`, detail: { track: t, level, days: o.durationDays, renewal: o.state === 'renew' },
        entries: [{ user: userId, account: 'purchased_coins', amount: -o.priceCoins }, { account: 'sys_coins_spent', amount: o.priceCoins }],
      });
      // The database works out both times: JavaScript dates would lose the microseconds.
      const m = (await tx.one(
        `INSERT INTO memberships (user_id, ${column}, starts_at, ends_at, ledger_transaction_id)
         SELECT $1::uuid, $2::int, s.at, s.at + make_interval(days => $3), $4::uuid FROM (SELECT greatest(now(), max(ends_at)) AS at FROM memberships WHERE user_id = $1 AND ${column} = $2) s RETURNING id, starts_at, ends_at`, [userId, level, o.durationDays, ledgerId]))!;
      await this.giveItems(tx, userId, t, level, m.id);
      return { membershipId: m.id as string, level, startsAt: m.starts_at as Date, endsAt: m.ends_at as Date };
    }));
  }

  /** A period given by an administrator: no coins move. It starts now, or after the time the person already has on this level. */
  async grant(tx: Sql, adminId: string, userId: string, t: Track, level: number, days: number, reason: string) {
    const { column, table } = TRACKS[t];
    await lockBag(tx, userId);
    const m = (await tx.one(
      `INSERT INTO memberships (user_id, ${column}, starts_at, ends_at, granted_by, grant_reason)
       SELECT $1::uuid, $2::int, s.at, s.at + make_interval(days => $3), $4::uuid, $5::text FROM (SELECT greatest(now(), max(ends_at)) AS at FROM memberships WHERE user_id = $1 AND ${column} = $2) s RETURNING id, starts_at, ends_at`, [userId, level, days, adminId, reason]))!;
    await this.giveItems(tx, userId, t, level, m.id);
    const name = (await tx.one(`SELECT name FROM ${table} WHERE level = $1`, [level]))!.name as string, until = (l: string) => day(m.ends_at, l);
    await notify(tx, userId, 'membership', { en: { title: `You have ${name}`, body: `Mehfil Live gave you ${name} until ${until('en-GB')}.` }, ur: { title: `آپ کو ${name} مل گیا`, body: `محفل لائیو نے آپ کو ${until('ur-PK')} تک ${name} دیا ہے۔` } });
    return { membershipId: m.id as string, startsAt: m.starts_at as Date, endsAt: m.ends_at as Date };
  }

  /** Ends a given period now. Its items stay only as long as another period of the same level lasts. */
  async endGrant(tx: Sql, membershipId: string) {
    const m = await tx.one('SELECT user_id, vip_level, svip_level, granted_by, ends_at > now() AS running FROM memberships WHERE id = $1', [membershipId]);
    if (!m) throw notFound('Membership');
    if (!m.granted_by) throw conflict('paid_membership', 'This membership was paid for, so it runs until its end.');
    if (!m.running) throw conflict('already_ended', 'This membership has already ended.');
    await lockBag(tx, m.user_id);
    const ended = (await tx.one(`UPDATE memberships SET ends_at = greatest(now(), starts_at + interval '1 microsecond'), end_notified_at = now() WHERE id = $1 RETURNING ends_at`, [membershipId]))!;
    const other = await tx.one('SELECT id, ends_at FROM memberships WHERE user_id = $1 AND vip_level IS NOT DISTINCT FROM $2 AND svip_level IS NOT DISTINCT FROM $3 AND id <> $4 AND ends_at > now() ORDER BY ends_at DESC LIMIT 1', [m.user_id, m.vip_level, m.svip_level, membershipId]);
    // The end is copied inside the database, which keeps its microseconds.
    await tx.query(`UPDATE inventory i SET source_reference = o.id, expires_at = o.ends_at, equipped = i.equipped AND o.ends_at > now() FROM memberships o WHERE o.id = $2 AND i.source IN ('vip', 'svip') AND i.source_reference = $1 AND i.revoked_at IS NULL`, [membershipId, other?.id ?? membershipId]);
    return { userId: m.user_id as string, track: (m.vip_level === null ? 'svip' : 'vip') as Track, level: (m.vip_level ?? m.svip_level) as number, endsAt: ended.ends_at as Date };
  }

  /** Puts the level's items in the bag until the membership ends. New ones are worn at once, unless the person chose another frame or entrance. */
  private async giveItems(tx: Sql, userId: string, t: Track, level: number, membershipId: string) {
    const { frame_id, entrance_effect_id, badge_id, bubble_id: decoration_id } = (await tx.one(`SELECT frame_id, entrance_effect_id, badge_id, bubble_id FROM ${TRACKS[t].table} WHERE level = $1`, [level]))!;
    const items = { frame_id, entrance_effect_id, badge_id, decoration_id } as Record<string, string | null>;
    await tx.query('UPDATE inventory SET equipped = false WHERE user_id = $1 AND equipped AND expires_at <= now()', [userId]);
    for (const [column, itemId] of Object.entries(items)) {
      if (!itemId) continue;
      const place = column === 'decoration_id' ? `decoration_kind = 'bubble'` : `${column} IS NOT NULL`;
      const have = await tx.one(`SELECT id FROM inventory WHERE user_id = $1 AND ${column} = $2 AND source = $3 AND revoked_at IS NULL AND expires_at > now() ORDER BY expires_at DESC LIMIT 1`, [userId, itemId, t]);
      if (have) {
        await tx.query('UPDATE inventory i SET source_reference = m.id, expires_at = m.ends_at FROM memberships m WHERE i.id = $1 AND m.id = $2 AND m.ends_at > i.expires_at', [have.id, membershipId]);
        continue;
      }
      await tx.query(`UPDATE inventory SET equipped = false WHERE user_id = $1 AND equipped AND ${place} AND source = $2`, [userId, t]);
      await tx.query(
        `INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at, ${column === 'decoration_id' ? 'decoration_kind, ' : ''}equipped)
         SELECT $1::uuid, $2::uuid, $3::text, m.id, m.ends_at, ${column === 'decoration_id' ? `'bubble', ` : ''}${column === 'badge_id' ? 'true' : `NOT EXISTS (SELECT 1 FROM inventory i WHERE i.user_id = $1 AND i.equipped AND i.${place})`} FROM memberships m WHERE m.id = $4`, [userId, itemId, t, membershipId]);
    }
  }
}

@ApiTags('VIP and SVIP') @ApiBearerAuth()
@Controller('v1/memberships')
export class MembershipsController {
  constructor(@Inject(Memberships) private readonly memberships: Memberships, @Inject(Db) private readonly db: Db) {}

  /** My levels and the levels on sale. Both lists are empty until the owner opens a level. */
  @Get() @UserOnly()
  overview(@Me() me: UserCtx) { return this.memberships.overview(me.id); }

  /** Come into rooms without being announced. It works while an SVIP level with this benefit is held. */
  @Put('hidden-entry') @UserOnly() @HttpCode(204)
  async hide(@Me() me: UserCtx, @Body({ schema: hideBody }) b: z.output<typeof hideBody>) {
    if (b.on && !(await this.db.one(`SELECT ${HAS('$1', 'invisibleEntry')} AS yes`, [me.id]))!.yes) throw forbidden('not_eligible', 'This needs an SVIP level with invisible entry.');
    await this.db.query('UPDATE profiles SET hidden_entry = $2 WHERE user_id = $1', [me.id, b.on]);
  }

  /** Send the same requestId again after a lost reply: the level is charged once. */
  @Post(':track/:level/buy') @UserOnly() @HttpCode(200)
  buy(@Me() me: UserCtx, @Param('track', { schema: track }) t: Track, @Param('level', { schema: levelNumber }) level: number, @Body({ schema: buyBody }) b: z.output<typeof buyBody>) {
    return this.memberships.buy(me.id, t, level, b);
  }
}

/** Tells members before and when a membership ends. Safe to run on several servers at once. */
@Injectable()
export class MembershipJobs implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run().catch((e: Error) => console.error('membership jobs', e.message)), 10 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async run() {
    // Three days before, or half way through a shorter period. Nobody is told about a period that another one outlasts.
    await this.tell('reminded_at', `m.ends_at > now() AND now() >= m.ends_at - least(interval '3 days', (m.ends_at - m.starts_at) / 2)`, (name, at) => ({
      en: { title: `${name} ends soon`, body: `Your ${name} membership ends on ${at.en}.` }, ur: { title: `${name} ختم ہونے والا ہے`, body: `آپ کی ${name} ممبرشپ ${at.ur} کو ختم ہو جائے گی۔` },
    }));
    await this.tell('end_notified_at', `m.ends_at <= now() AND m.ends_at > now() - interval '2 days'`, (name) => ({
      en: { title: `${name} has ended`, body: `Your ${name} membership and the items that came with it have ended.` }, ur: { title: `${name} ختم ہو گیا`, body: `آپ کی ${name} ممبرشپ اور اس کے ساتھ ملی چیزیں ختم ہو گئی ہیں۔` },
    }));
  }

  private tell(mark: 'reminded_at' | 'end_notified_at', due: string, text: (name: string, at: { en: string; ur: string }) => Parameters<typeof notify>[3]) {
    return this.db.tx(async (tx) => {
      const rows = await tx.query(
        `UPDATE memberships m SET ${mark} = now() WHERE m.id IN (
           SELECT m.id FROM memberships m WHERE m.${mark} IS NULL AND ${due}
             AND NOT EXISTS (SELECT 1 FROM memberships n WHERE n.user_id = m.user_id AND (n.vip_level IS NULL) = (m.vip_level IS NULL) AND n.ends_at > m.ends_at) LIMIT 500 FOR UPDATE SKIP LOCKED)
         RETURNING m.user_id, m.ends_at, coalesce((SELECT name FROM vip_levels WHERE level = m.vip_level), (SELECT name FROM svip_levels WHERE level = m.svip_level)) AS name`);
      for (const r of rows) await notify(tx, r.user_id, 'membership', text(r.name, { en: day(r.ends_at, 'en-GB'), ur: day(r.ends_at, 'ur-PK') }));
    });
  }
}
const day = (d: Date, locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'Asia/Karachi', numberingSystem: 'latn' }).format(d);
