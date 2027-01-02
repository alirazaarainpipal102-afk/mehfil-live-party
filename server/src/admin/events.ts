import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { lines, text } from '../common/text.js';
import { DECOR, decorKind } from '../content/store.js';
import { PERSONAL, type Board } from '../events/boards.js';
import { boardParam, EVENT, EVENT_FROM, Events, KINDS, rankingQuery, reward, rules, STATE, type Reward } from '../events/events.js';
import { notify } from '../notifications/notify.js';
import { audit } from './audit.js';

const uuid = { schema: z.uuid() }, reason = z.string().trim().min(5).max(500), time = z.iso.datetime({ offset: true });
const PAGE = 25, DAY = 86_400_000;
const search = z.object({ state: z.enum(['draft', 'upcoming', 'running', 'finishing', 'ended', 'cancelled']).optional(), page: z.coerce.number().int().min(1).max(1000).default(1) });
const event = z.object({
  title: text(3, 60), titleUr: text(0, 60), description: lines(0, 1000), descriptionUr: lines(0, 1000), kind: z.enum(KINDS), board: boardParam.nullable(),
  startsAt: time, endsAt: time, repeats: z.boolean(), rules, rewards: z.array(reward).max(20), bannerId: z.uuid().nullable(),
}).strict()
  .refine((e) => Date.parse(e.startsAt) < Date.parse(e.endsAt), 'the end must be after the start')
  .refine((e) => e.board || !e.rewards.length, 'rewards need a competition')
  .refine((e) => !e.rules.minAccountDays || (e.board && PERSONAL.includes(e.board)), 'the age of an account counts only where people compete')
  .refine((e) => (e.board === 'players' ? !e.rules.categories.length : !e.rules.games?.length), 'gift categories count for gifts, games only for players')
  .refine((e) => !e.repeats || fits(e), 'a repeating event must be daily, weekly or monthly and end before it starts again; a monthly one starts by the 28th and lasts at most 27 days or exactly a month');
type Input = z.output<typeof event>;
const why = z.object({ reason }).strict(), onOff = z.object({ on: z.boolean(), reason }).strict();

function fits(e: { kind: string; startsAt: string; endsAt: string }) {
  const s = new Date(Date.parse(e.startsAt) + 5 * 36e5), long = Date.parse(e.endsAt) - Date.parse(e.startsAt); // Pakistan time, written as UTC
  if (e.kind === 'daily') return long <= DAY;
  if (e.kind === 'weekly') return long <= 7 * DAY;
  const month = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, s.getUTCDate()) - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  return e.kind === 'monthly' && s.getUTCDate() <= 28 && (long <= 27 * DAY || long === month);
}

@ApiTags('Admin: rankings')
@Controller('v1/admin/rankings')
export class AdminRankingsController {
  constructor(@Inject(Events) private readonly events: Events, @Inject(Db) private readonly db: Db) {}
  /** The same order as in the app, first 100. */
  @Get(':board') @Perm('games.manage')
  board(@Param('board', { schema: boardParam }) b: Board, @Query({ schema: rankingQuery }) q: z.output<typeof rankingQuery>) { return this.events.ranking(b, q.period, 100, undefined, q.game); }

  /** The badges a board gave, newest first. */
  @Get(':board/badges') @Perm('games.manage')
  async badges(@Param('board', { schema: boardParam }) b: Board) {
    const [awards, on] = await Promise.all([
      this.db.query(`SELECT w.id, r.period, r.from_at AS "from", w.place, w.score, w.revoked_at AS "revokedAt", w.revoke_reason AS "revokeReason", d.name AS badge, u.id AS "userId", u.public_id AS "publicId", p.display_name AS "displayName"
        FROM ranking_awards w JOIN ranking_results r ON r.id = w.result_id JOIN inventory i ON i.id = w.inventory_id JOIN badges d ON d.id = i.badge_id JOIN users u ON u.id = w.user_id JOIN profiles p ON p.user_id = u.id
        WHERE r.board = $1 ORDER BY r.until_at DESC, r.period, w.place LIMIT 60`, [b]),
      this.db.one(`SELECT value <> 'null'::jsonb AS "on" FROM app_settings WHERE key = 'ranking_badges_since'`),
    ]);
    return { on: on!.on as boolean, awards };
  }

  /** Badges for every ranking, on or off. Days, weeks and months that end while it is off give none, also later. */
  @Put('badges') @Perm('games.manage') @HttpCode(204)
  async badgesOn(@Admin() a: AdminCtx, @Body({ schema: onOff }) b: z.output<typeof onOff>) {
    await this.db.tx(async (tx) => {
      if (await tx.one(`UPDATE app_settings SET value = CASE WHEN $1 THEN to_jsonb(now()) ELSE 'null'::jsonb END WHERE key = 'ranking_badges_since' AND (value <> 'null'::jsonb) <> $1 RETURNING key`, [b.on])) {
        await audit(tx, a, 'ranking.badges_changed', { type: 'setting', id: 'ranking_badges_since' }, { on: b.on }, b.reason);
      }
    });
  }

  /** Takes a ranking badge out of the winner's bag, for example after reversed gifts. */
  @Post('awards/:award/revoke') @Perm('games.manage') @HttpCode(204)
  async revoke(@Admin() a: AdminCtx, @Param('award', uuid) award: string, @Body({ schema: why }) b: z.output<typeof why>) {
    await this.db.tx(async (tx) => {
      const w = await tx.one('SELECT w.*, r.board, r.period FROM ranking_awards w JOIN ranking_results r ON r.id = w.result_id WHERE w.id = $1 FOR UPDATE OF w', [award]);
      if (!w) throw notFound('Badge');
      if (w.revoked_at) throw conflict('already_revoked', 'This badge was already taken back.');
      await tx.query('UPDATE ranking_awards SET revoked_at = now(), revoked_by = $2, revoke_reason = $3 WHERE id = $1', [award, a.id, b.reason]);
      await tx.query('UPDATE inventory SET revoked_at = now(), equipped = false WHERE id = $1 AND revoked_at IS NULL', [w.inventory_id]);
      await notify(tx, w.user_id, 'event', { en: { title: 'Rankings', body: 'Mehfil Live took back a badge you had from a ranking.' }, ur: { title: 'رینکنگ', body: 'محفل لائیو نے رینکنگ کا آپ کا ایک بیج واپس لے لیا ہے۔' } }, { ranking: w.board });
      await audit(tx, a, 'ranking.badge_revoked', { type: 'user', id: w.user_id }, { board: w.board, period: w.period, place: w.place, inventoryId: w.inventory_id }, b.reason);
    });
  }
}

@ApiTags('Admin: events')
@Controller('v1/admin/events')
export class AdminEventsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Events) private readonly events: Events) {}

  @Get() @Perm('games.manage')
  async list(@Query({ schema: search }) s: z.output<typeof search>) {
    const where = `($1::text IS NULL OR ${STATE} = $1)`, args = [s.state ?? null];
    const [events, total] = await Promise.all([
      this.db.query(`SELECT ${EVENT}, e.repeats, jsonb_array_length(e.rewards) AS "rewardCount" FROM ${EVENT_FROM} WHERE ${where}
        ORDER BY CASE ${STATE} WHEN 'finishing' THEN 0 WHEN 'running' THEN 1 WHEN 'upcoming' THEN 2 WHEN 'draft' THEN 3 ELSE 4 END, CASE WHEN e.status = 'published' THEN e.starts_at END, e.ends_at DESC, e.id LIMIT ${PAGE} OFFSET $2`, [...args, (s.page - 1) * PAGE]),
      this.db.one(`SELECT count(*)::int AS n FROM ${EVENT_FROM} WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, events };
  }

  /** What the form offers. Only items marked as event items can be prizes. */
  @Get('options') @Perm('games.manage')
  async options() {
    const [categories, banners, usual, ...items] = await Promise.all([
      this.db.query('SELECT key, name FROM gift_categories ORDER BY sort_order'),
      this.db.query(`SELECT id, title FROM banners WHERE placement = 'event' AND active ORDER BY created_at DESC LIMIT 100`),
      this.db.query(`SELECT r.place, r.badge_id AS id FROM ranking_badges r JOIN badges b ON b.id = r.badge_id AND b.active AND b.eligibility = 'event' WHERE r.board = 'event' ORDER BY r.place`),
      ...decorKind.options.map((k) => this.db.query(`SELECT id, name FROM ${DECOR[k].table} WHERE eligibility = 'event' AND active ORDER BY name, id`)),
    ]);
    return { categories, banners, usual, items: decorKind.options.flatMap((kind, i) => items[i].map((d) => ({ kind, id: d.id as string, name: d.name as string }))) };
  }

  @Get(':id') @Perm('games.manage')
  async detail(@Param('id', uuid) id: string) {
    const e = await this.db.one(`SELECT ${EVENT}, e.repeats, e.rewards, e.banner_id AS "bannerId", e.status_reason AS "statusReason", e.published_at AS "publishedAt", e.settled_at AS "settledAt", e.previous_id AS "previousId",
      (SELECT id FROM events n WHERE n.previous_id = e.id) AS "nextId", a.name AS "createdBy" FROM ${EVENT_FROM} LEFT JOIN admin_accounts a ON a.id = e.created_by WHERE e.id = $1`, [id]);
    if (!e) throw notFound('Event');
    const [rewards, results, awards] = await Promise.all([
      this.events.named(e.rewards), this.events.results(e),
      this.db.query(`SELECT w.id, w.place, w.reward, w.created_at AS "createdAt", w.revoked_at AS "revokedAt", w.revoke_reason AS "revokeReason", u.id AS "userId", u.public_id AS "publicId", p.display_name AS "displayName"
        FROM event_awards w JOIN users u ON u.id = w.user_id JOIN profiles p ON p.user_id = u.id WHERE w.event_id = $1 ORDER BY w.place, w.reward`, [id]),
    ]);
    return { ...e, rewards, items: results.items, awards: awards.map((w) => ({ ...w, item: rewards[w.reward as number]?.name ?? '' })) };
  }

  /** New events are drafts that only administrators see. */
  @Post() @Perm('games.manage')
  create(@Admin() a: AdminCtx, @Body({ schema: event }) b: Input) {
    return this.db.tx(async (tx) => {
      await this.check(tx, b);
      const id = (await tx.one(
        `INSERT INTO events (title, title_ur, description, description_ur, kind, board, starts_at, ends_at, repeats, eligibility, rewards, banner_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`, [...this.values(b), a.id]))!.id as string;
      await audit(tx, a, 'event.created', { type: 'event', id }, { after: b });
      return { id };
    });
  }

  /** Once an event has started only its texts, banner and repetition can change. */
  @Put(':id') @Perm('games.manage') @HttpCode(204)
  async update(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Body({ schema: event }) b: Input) {
    await this.change(id, async (tx, e) => {
      await this.check(tx, b, e.rewards);
      if (e.status === 'published' && !e.started) this.notPast(b.startsAt);
      await tx.query(
        `UPDATE events SET title = $2, title_ur = $3, description = $4, description_ur = $5, kind = $6, board = $7, starts_at = $8, ends_at = $9, repeats = $10, eligibility = $11, rewards = $12, banner_id = $13 WHERE id = $1`, [id, ...this.values(b)]);
      const { started: _, ...before } = e;
      await audit(tx, a, 'event.updated', { type: 'event', id }, { before, after: b });
    });
  }

  @Post(':id/publish') @Perm('games.manage') @HttpCode(204)
  async publish(@Admin() a: AdminCtx, @Param('id', uuid) id: string) {
    await this.change(id, async (tx, e) => {
      if (e.status !== 'draft') throw conflict('already_published', 'This event is already published.');
      this.notPast(e.starts_at);
      await this.items(tx, e.rewards);
      await tx.query(`UPDATE events SET status = 'published', published_at = now() WHERE id = $1`, [id]);
      await audit(tx, a, 'event.published', { type: 'event', id }, { title: e.title });
    });
  }

  /** The event disappears from the app and nobody receives a reward. It cannot be undone, and it does not repeat. */
  @Post(':id/cancel') @Perm('games.manage') @HttpCode(204)
  async cancel(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Body({ schema: why }) b: z.output<typeof why>) {
    await this.change(id, async (tx, e) => {
      await tx.query(`UPDATE events SET status = 'cancelled', status_reason = $2 WHERE id = $1`, [id, b.reason]);
      await audit(tx, a, 'event.cancelled', { type: 'event', id }, { from: e.status }, b.reason);
    });
  }

  /** Takes one reward out of the winner's bag, for example after cheating. The places stay as they were. */
  @Post(':id/awards/:award/revoke') @Perm('games.manage') @HttpCode(204)
  async revoke(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Param('award', uuid) award: string, @Body({ schema: why }) b: z.output<typeof why>) {
    await this.db.tx(async (tx) => {
      const w = await tx.one('SELECT w.*, e.title, e.title_ur FROM event_awards w JOIN events e ON e.id = w.event_id WHERE w.id = $1 AND w.event_id = $2 FOR UPDATE OF w', [award, id]);
      if (!w) throw notFound('Reward');
      if (w.revoked_at) throw conflict('already_revoked', 'This reward was already taken back.');
      await tx.query('UPDATE event_awards SET revoked_at = now(), revoked_by = $2, revoke_reason = $3 WHERE id = $1', [award, a.id, b.reason]);
      await tx.query('UPDATE inventory SET revoked_at = now(), equipped = false WHERE id = $1 AND revoked_at IS NULL', [w.inventory_id]);
      await notify(tx, w.user_id, 'event', { en: { title: w.title, body: 'Mehfil Live took back your reward from this event.' }, ur: { title: w.title_ur || w.title, body: 'محفل لائیو نے اس ایونٹ کا آپ کا انعام واپس لے لیا ہے۔' } }, { eventId: id });
      await audit(tx, a, 'event.reward_revoked', { type: 'user', id: w.user_id }, { eventId: id, place: w.place, inventoryId: w.inventory_id }, b.reason);
    });
  }

  private values(b: Input) { return [b.title, b.titleUr, b.description, b.descriptionUr, b.kind, b.board, b.startsAt, b.endsAt, b.repeats, b.rules, JSON.stringify(b.rewards), b.bannerId]; }
  private notPast(start: string | Date) {
    if (+new Date(start) < Date.now() - 10 * 60_000) throw bad('start_passed', 'The start has already passed. Choose a later start.');
  }
  private async change(id: string, fn: (tx: Sql, e: Row) => Promise<void>) {
    try {
      await this.db.tx(async (tx) => {
        const e = await tx.one('SELECT e.*, e.starts_at <= now() AS started FROM events e WHERE id = $1 FOR UPDATE', [id]);
        if (!e) throw notFound('Event');
        await fn(tx, e);
      });
    } catch (e) {
      const broken = (e as { constraint?: string }).constraint;
      if (broken === 'event_over') throw conflict('event_over', 'This event is over and stays as it is.');
      if (broken === 'event_started') throw conflict('event_started', 'This event has started. Its dates, rules and rewards can no longer change.');
      throw e;
    }
  }
  private async check(tx: Sql, b: Input, old: Reward[] = []) {
    const known = new Set((await tx.query('SELECT key FROM gift_categories')).map((c) => c.key));
    if (b.rules.categories.some((c) => !known.has(c))) throw notFound('Gift category');
    if (b.bannerId && !await tx.one(`SELECT 1 FROM banners WHERE id = $1 AND placement = 'event'`, [b.bannerId])) throw notFound('Event banner');
    // An item that was switched off later stays promised where it already was.
    await this.items(tx, b.rewards.filter((r) => !old.some((o) => o.kind === r.kind && o.itemId === r.itemId)));
  }
  private async items(tx: Sql, list: Reward[]) {
    for (const r of list) {
      if (!await tx.one(`SELECT 1 FROM ${DECOR[r.kind].table} WHERE id = $1 AND active AND eligibility = 'event'`, [r.itemId])) throw bad('not_an_event_item', 'A reward must be an active frame, entrance or badge marked as an event item.');
    }
  }
}
