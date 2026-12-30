import { Controller, Get, Inject, Injectable, Param, Query, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BLOCKED, Me, UserOnly, type UserCtx } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, type Row, type Sql } from '../common/db.js';
import { notFound } from '../common/errors.js';
import { DECOR, decorKind } from '../content/store.js';
import { gameParam, type Game } from '../games/config.js';
import { notify } from '../notifications/notify.js';
import { period, RANGE, type Period } from '../social/family-ranking.js';
import { boardSql, BOARDS, mineOn, myPlace, rowOf, top, type Board, type Mine, type Span } from './boards.js';

export const KINDS = ['daily', 'weekly', 'monthly', 'gift', 'room', 'family', 'host', 'seasonal', 'promotion', 'game'] as const;
export const boardParam = z.enum(BOARDS);
/** One prize: every place from..to receives this item. Coins are never a prize here; that would need the owner's decision and the ledger. */
export const reward = z.object({
  from: z.number().int().min(1).max(100), to: z.number().int().min(1).max(100), kind: decorKind, itemId: z.uuid(), days: z.number().int().min(1).max(3650).nullable(),
}).strict().refine((r) => r.from <= r.to, 'the last place must not be above the first');
export type Reward = z.output<typeof reward>;
export const rules = z.object({
  /** Empty: every gift counts. */
  categories: z.array(z.string().max(40)).max(20).default([]),
  /** For players: only these games count. Empty or missing: every game. */
  games: z.array(gameParam).max(10).optional(),
  minAccountDays: z.number().int().min(0).max(365).default(0),
  /** Coins, or points of the games, needed for a reward. */
  minScore: z.number().int().min(0).max(1e12).default(0),
}).strict();
export type Rules = z.output<typeof rules>;
export const rankingQuery = period.extend({ game: gameParam.optional() });

/** After the end, gifts that were already on their way are still saved. Results are fixed a minute later. */
const SETTLE_AFTER = `interval '1 minute'`, EVERY_MS = 20_000, SHOWN = 100;
export const STATE = `CASE WHEN e.status IN ('draft','cancelled') THEN e.status WHEN e.status = 'settled' THEN 'ended' WHEN e.starts_at > now() THEN 'upcoming' WHEN e.ends_at > now() THEN 'running' ELSE 'finishing' END`;
export const EVENT = `e.id, e.title, e.title_ur AS "titleUr", e.description, e.description_ur AS "descriptionUr", e.kind, e.board, e.starts_at AS "startsAt", e.ends_at AS "endsAt", e.eligibility AS rules, ${STATE} AS state,
  coalesce(b.image_url, '') AS "bannerUrl"`;
export const EVENT_FROM = 'events e LEFT JOIN banners b ON b.id = e.banner_id';

/** Weekly, monthly and event results come from the same place, so they cannot disagree. */
@Injectable()
export class Events implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.settleDue().catch((e: Error) => console.error('events', e.message)).finally(() => { this.running = undefined; }); }, EVERY_MS);
    this.timer.unref();
  }
  async onModuleDestroy() { clearInterval(this.timer); await this.running; }

  async range(p: Period): Promise<Span> { return (await this.db.one(`SELECT ${RANGE[p][0]} AS "from", ${RANGE[p][1]} AS "until"`)) as unknown as Span; }
  async ranking(b: Board, p: Period, limit: number, me?: string, game?: Game) {
    const span = { ...await this.range(p), only: b === 'players' && game ? [game] : [] };
    const [items, mine] = await Promise.all([top(this.db, b, span, limit), me ? myPlace(this.db, b, span, me) : null]);
    return { board: b, period: p, from: span.from, until: span.until, items, mine };
  }

  /** Rewards with the name and picture of each item. */
  async named(list: Reward[], sql: Sql = this.db) {
    const found = new Map<string, Row>();
    for (const kind of decorKind.options) {
      const ids = list.filter((r) => r.kind === kind).map((r) => r.itemId);
      if (ids.length) for (const d of await sql.query(`SELECT id, name, asset_url AS "assetUrl" FROM ${DECOR[kind].table} WHERE id = ANY($1)`, [ids])) found.set(`${kind}:${d.id}`, d);
    }
    return list.map((r) => ({ ...r, name: (found.get(`${r.kind}:${r.itemId}`)?.name ?? '') as string, assetUrl: (found.get(`${r.kind}:${r.itemId}`)?.assetUrl ?? '') as string }));
  }
  span(e: Row): Span { const r = e.rules as Rules; return { from: e.startsAt, until: e.endsAt, only: e.board === 'players' ? r.games ?? [] : r.categories, minAccountDays: r.minAccountDays }; }

  /** The list of an event: counted from the gifts while it runs, and the fixed results afterwards. */
  async results(e: Row, me?: string) {
    const board = e.board as Board | null;
    if (!board || !['running', 'finishing', 'ended'].includes(e.state)) return { items: [], mine: null };
    if (e.state !== 'ended') {
      const [items, mine] = await Promise.all([top(this.db, board, this.span(e), SHOWN, true), me ? myPlace(this.db, board, this.span(e), me, true) : null]);
      return { items, mine };
    }
    const d = rowOf(board);
    const [items, ids] = await Promise.all([
      this.db.query(`SELECT s.place, s.score, ${d.row} FROM event_scores s JOIN ${d.from} ON ${d.id} = s.subject_id WHERE s.event_id = $1 ORDER BY s.place LIMIT ${SHOWN}`, [e.id]),
      me ? mineOn(this.db, board, me) : [],
    ]);
    const mine = ids.length ? await this.db.one('SELECT subject_id AS id, place, score FROM event_scores WHERE event_id = $1 AND subject_id = ANY($2) ORDER BY place LIMIT 1', [e.id, ids]) : null;
    return { items, mine: (mine ?? (ids.length ? { id: ids[0], place: null, score: 0 } : null)) as Mine | null };
  }

  async list() {
    const all = await this.db.query(
      `SELECT ${EVENT} FROM ${EVENT_FROM} WHERE e.status IN ('published','settled') AND e.ends_at > now() - interval '30 days' ORDER BY e.starts_at, e.id LIMIT 300`);
    const of = (...states: string[]) => all.filter((e) => states.includes(e.state));
    return { running: of('running', 'finishing').sort((a, b) => a.endsAt - b.endsAt), upcoming: of('upcoming'), ended: of('ended').sort((a, b) => b.endsAt - a.endsAt).slice(0, 30) };
  }
  async view(id: string, me: string) {
    const e = await this.db.one(`SELECT ${EVENT}, e.rewards, coalesce((SELECT json_agg(json_build_object('key', c.key, 'name', c.name, 'nameUr', c.name_ur) ORDER BY c.sort_order) FROM gift_categories c WHERE e.eligibility->'categories' ? c.key), '[]') AS categories
      FROM ${EVENT_FROM} WHERE e.id = $1 AND e.status IN ('published','settled')`, [id]);
    if (!e) throw notFound('Event');
    const [rewards, results] = await Promise.all([this.named(e.rewards), this.results(e, me)]);
    return { ...e, rewards, ...results };
  }

  /** Fixes the results of every event that has ended. Safe on several servers at once; one broken event does not stop the others. */
  async settleDue() {
    for (const { id } of await this.db.query(`SELECT id FROM events WHERE status = 'published' AND ends_at <= now() - ${SETTLE_AFTER} ORDER BY ends_at LIMIT 100`)) {
      await this.settle(id).catch((e: Error) => console.error('event not settled', id, e.message));
    }
  }
  /** Results, rewards, messages and the next repetition are saved together or not at all. */
  private settle(id: string) {
    return this.db.tx(async (tx) => {
      const e = await tx.one(
        `SELECT e.*, e.starts_at AS "startsAt", e.ends_at AS "endsAt", e.eligibility AS rules FROM events e WHERE id = $1 AND status = 'published' AND ends_at <= now() - ${SETTLE_AFTER} FOR UPDATE SKIP LOCKED`, [id]);
      if (!e) return;
      if (e.board) {
        const q = boardSql(e.board, this.span(e), true);
        await tx.query(`${q.sql} INSERT INTO event_scores (event_id, subject_id, score, place, winner_id) SELECT $4, id, score, place, winner FROM board`, [...q.args, id]);
        await this.award(tx, e);
      }
      await tx.query(`UPDATE events SET status = 'settled', settled_at = now() WHERE id = $1`, [id]);
      if (e.repeats) await this.repeat(tx, e);
    });
  }

  private async award(tx: Sql, e: Row) {
    const list = await this.named(e.rewards, tx), least = (e.rules as Rules).minScore, won = new Map<string, { place: number; names: string[] }>();
    const last = Math.max(0, ...list.map((r) => r.to));
    // In the order of the people, so that two events settling together cannot wait for each other.
    const winners = await tx.query(
      `SELECT s.place, s.winner_id AS id FROM event_scores s JOIN users u ON u.id = s.winner_id WHERE s.event_id = $1 AND s.place <= $2 AND s.score >= $3 AND NOT ${BLOCKED} ORDER BY s.winner_id, s.place`, [e.id, last, least]);
    for (const w of winners) {
      for (const [i, r] of list.entries()) {
        if (w.place < r.from || w.place > r.to) continue;
        const { column } = DECOR[r.kind];
        await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('bag:' || $1::text, 0))`, [w.id]);
        // A timed item that the person already has continues after its present end.
        const item = (await tx.one(
          `INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at)
           SELECT $1, $2, 'event', $3, greatest(now(), (SELECT max(expires_at) FROM inventory WHERE user_id = $1 AND ${column} = $2 AND revoked_at IS NULL)) + make_interval(days => $4::int) RETURNING id`,
          [w.id, r.itemId, `event:${e.id}`, r.days]))!;
        await tx.query('INSERT INTO event_awards (event_id, place, reward, user_id, inventory_id) VALUES ($1,$2,$3,$4,$5)', [e.id, w.place, i, w.id, item.id]);
        const x: { place: number; names: string[] } = won.get(w.id) ?? { place: w.place, names: [] };
        x.names.push(r.name);
        won.set(w.id, x);
      }
    }
    for (const [user, { place, names }] of won) {
      await notify(tx, user, 'event', {
        en: { title: e.title, body: `You finished at number ${place}. Your reward: ${names.join(', ')}.` },
        ur: { title: e.title_ur || e.title, body: `آپ نمبر ${place} پر رہے۔ آپ کا انعام: ${names.join('، ')}۔` },
      }, { eventId: e.id });
    }
  }

  /** Same rules, one day, week or month later in Pakistan time. An event of exactly one month stays one month long. */
  private repeat(tx: Sql, e: Row) {
    const step = `interval '1 ${{ daily: 'day', weekly: 'week', monthly: 'month' }[e.kind as string]}'`, local = (c: string) => `(${c} AT TIME ZONE 'Asia/Karachi')`;
    return tx.query(
      `INSERT INTO events (title, title_ur, description, description_ur, kind, board, starts_at, ends_at, eligibility, rewards, banner_id, status, created_by, repeats, previous_id, published_at)
       SELECT title, title_ur, description, description_ur, kind, board, ${local('s')}, ${local(`CASE WHEN ${local('starts_at')} + ${step} = ${local('ends_at')} THEN s + ${step} ELSE s + (ends_at - starts_at) END`)},
         eligibility, rewards, banner_id, 'published', created_by, true, id, now()
       FROM events, LATERAL (SELECT ${local('starts_at')} + ${step} AS s) n WHERE id = $1`, [e.id]);
  }
}

@ApiTags('Rankings') @ApiBearerAuth()
@Controller('v1/rankings')
export class RankingsController {
  constructor(@Inject(Events) private readonly events: Events) {}
  /** The best 50 by the coins of the gifts sent or received, for `players` by their game points (of one `game` if given), for `lucky` by lucky points, for `golden_glory` by the coins of Golden Glory gifts sent, and `mine`: my own place, or that of my room, family or agency. */
  @Get(':board') @UserOnly()
  board(@Me() me: UserCtx, @Param('board', { schema: boardParam }) b: Board, @Query({ schema: rankingQuery }) q: z.output<typeof rankingQuery>) { return this.events.ranking(b, q.period, 50, me.id, q.game); }
}

@ApiTags('Events') @ApiBearerAuth()
@Controller('v1/events')
export class EventsController {
  constructor(@Inject(Events) private readonly events: Events) {}
  /** Events that run, that are coming, and that ended in the last 30 days. */
  @Get() @UserOnly()
  list() { return this.events.list(); }
  /** One event with its rewards, the first 100 places and my own. `finishing`: it has ended and the results are being fixed. */
  @Get(':id') @UserOnly()
  view(@Me() me: UserCtx, @Param('id', { schema: z.uuid() }) id: string) { return this.events.view(id, me.id); }
}
