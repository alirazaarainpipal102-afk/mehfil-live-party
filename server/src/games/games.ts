import { Body, Controller, Get, HttpCode, Inject, Injectable, Logger, Param, Post, Query, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, isDuplicate, type Row, type Sql } from '../common/db.js';
import { AppError, bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { notifyOnce } from '../notifications/notify.js';
import { Live, type Outgoing } from '../rooms/live.js';
import { PERSON } from '../rooms/snapshot.js';
import { areFriends, mayContact, nameOf } from '../social/people.js';
import { configOf, gameParam, GAMES, isQuiz, LEVELS, MODES, type Game, type GameConfig } from './config.js';
import { IllegalMove, playing, TURN_GAMES, type Base, type Ctx, type Engine } from './engines.js';
import { playPoints, postPlay } from './play-points.js';
import { advance, answer, dropQuiz, QUIZ, quizEnds, quizView, startQuiz, type QuizMove, type QuizState } from './quiz.js';

/** Saved in game_sessions.state. `auto`: the table was opened by quick play and starts by itself. */
interface Saved { core?: Base; config?: GameConfig; missed?: Record<string, number>; auto?: boolean; /** Who already got their play points back. */ paidOut?: string[] }
interface Table { tx: Sql; row: Row; saved: Saved; players: Row[]; now: number }

const WAIT_MS = 10 * 60_000, GATHER_MS = 15_000, MISSES = 2, TICK_MS = 1000, OPEN_LIMIT = 30;
/** A game counts for the ranking when at least two people really played: this many own moves each. */
const REAL_MOVES = 3;
const ctx = (now: number): Ctx => ({ now, rng: (n) => randomInt(n) });
const name = (r: { game_key: string; mode: string }) => (isQuiz(r.game_key) ? 'quiz' : `${r.game_key}:${r.mode}`);
const turnEngine = (r: Row) => TURN_GAMES[name(r as never)] as Engine<Base, unknown> | undefined;
export const sizeOf = (game: Game, mode: string): { min: number; max: number; buyIn?: number; boot?: number } => (isQuiz(game) ? QUIZ : (({ min, max, buyIn, boot }) => ({ min, max, ...(buyIn && { buyIn, boot }) }))(TURN_GAMES[`${game}:${mode}`]));
/** SQL: one of the two blocked the other. */
const BLOCKS = (a: string, b: string) => `EXISTS (SELECT 1 FROM user_blocks k WHERE (k.blocker_id = ${a} AND k.blocked_id = ${b}) OR (k.blocker_id = ${b} AND k.blocked_id = ${a}))`;

const language = z.enum(['en', 'ur']);
const pick = z.object({ game: gameParam, mode: z.string().max(20), language: language.default('en') }).strict().refine((p) => MODES[p.game].includes(p.mode), 'this game has no such mode');
const open = z.object({ game: gameParam, mode: z.string().max(20), language: language.default('en'), roomId: z.uuid().optional() }).strict().refine((p) => MODES[p.game].includes(p.mode), 'this game has no such mode');
const move = z.discriminatedUnion('t', [
  z.object({ t: z.enum(['roll', 'draw', 'pass', 'done', 'see', 'pack', 'show', 'side', 'accept', 'decline']) }).strict(),
  z.object({ t: z.literal('token'), i: z.number().int().min(0).max(3) }).strict(),
  z.object({ t: z.literal('play'), i: z.number().int().min(0).max(120), end: z.enum(['l', 'r']).optional(), color: z.enum(['r', 'g', 'b', 'y']).optional() }).strict(),
  /** One place or number: a square, a column, a card, a guess. With `to`: a piece moves there. */
  z.object({ t: z.literal('at'), i: z.number().int().min(0).max(100), to: z.number().int().min(0).max(63).optional() }).strict(),
  z.object({ t: z.literal('shoot'), x: z.number().int().min(170).max(830), a: z.number().int().min(50).max(1750), p: z.number().int().min(5).max(100) }).strict(),
  z.object({ t: z.literal('chaal'), raise: z.boolean() }).strict(),
  z.object({ t: z.literal('choose'), kind: z.enum(['truth', 'dare']) }).strict(),
  z.object({ t: z.literal('answer'), index: z.number().int().min(0).max(50), answer: z.string().trim().min(1).max(200) }).strict(),
]);
type Pick = z.output<typeof pick>;

@Injectable()
export class Games implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Games');
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(@Inject(Db) private readonly db: Db, @Inject(Live) private readonly live: Live, @Inject(CONFIG) private readonly config: Config) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.tick().catch((e: Error) => this.log.error(e.message)).finally(() => { this.running = undefined; }); }, TICK_MS);
    this.timer.unref();
  }
  async onModuleDestroy() { clearInterval(this.timer); await this.running; }

  // ---- What there is

  async settings(sql: Sql, game: Game) {
    const g = (await sql.one('SELECT enabled, config FROM games WHERE key = $1', [game]))!;
    return { enabled: g.enabled as boolean, config: configOf(game, g.config) };
  }
  private async playable(sql: Sql, p: { game: Game; mode: string }) {
    const { enabled, config } = await this.settings(sql, p.game);
    if (!enabled || !(config.modes as string[]).includes(p.mode)) throw conflict('game_closed', 'This game is closed at the moment.');
    return config;
  }
  async home(me: string) {
    const rows = await this.db.query('SELECT key, enabled, config FROM games'), current = await this.db.one('SELECT s.id, s.game_key AS game, s.mode, s.status FROM game_players g JOIN game_sessions s ON s.id = g.session_id WHERE g.user_id = $1 AND g.active', [me]);
    return {
      games: GAMES.flatMap((game) => {
        const g = rows.find((r) => r.key === game)!, c = configOf(game, g.config);
        return g.enabled ? [{ game, seconds: c.seconds, points: c.points, dailyCounted: c.dailyCounted, questions: c.questions ?? null, modes: MODES[game].filter((m) => (c.modes as string[]).includes(m)).map((mode) => ({ mode, ...sizeOf(game, mode) })) }] : [];
      }),
      blindBox: !!rows.find((r) => r.key === 'blind_box')?.enabled, current: current ?? null,
    };
  }
  /** Tables that wait for players: those of one room, or the open ones. People who blocked each other do not see each other's. */
  async tables(me: string, roomId?: string) {
    if (roomId) await this.inRoom(this.db, roomId, me);
    return this.db.query(
      `SELECT s.id, s.game_key AS game, s.mode, s.language, s.max_players AS max, s.created_at AS "createdAt", json_agg(${PERSON} ORDER BY g.seat) AS players
       FROM game_sessions s JOIN game_players g ON g.session_id = s.id AND g.active JOIN users u ON u.id = g.user_id JOIN profiles p ON p.user_id = u.id
       WHERE s.status = 'waiting' AND s.room_id IS NOT DISTINCT FROM $2::uuid GROUP BY s.id
       HAVING count(*) < s.max_players AND NOT bool_or(${BLOCKS('g.user_id', '$1::uuid')}) ORDER BY s.created_at DESC LIMIT ${OPEN_LIMIT}`, [me, roomId ?? null]);
  }
  history(me: string) {
    return this.db.query(
      `SELECT s.id, s.game_key AS game, s.mode, s.finished_at AS "finishedAt", g.place, g.points, g.score, s.voided_at IS NOT NULL AS voided,
         (SELECT count(*)::int FROM game_players x WHERE x.session_id = s.id) AS players
       FROM game_players g JOIN game_sessions s ON s.id = g.session_id WHERE g.user_id = $1 AND s.status = 'finished' ORDER BY s.finished_at DESC LIMIT 50`, [me]);
  }

  // ---- Tables

  private async inRoom(sql: Sql, roomId: string, me: string) {
    if (!(await sql.one('SELECT 1 FROM room_visits WHERE room_id = $1 AND user_id = $2 AND left_at IS NULL', [roomId, me]))) throw forbidden('not_in_room', 'Join the room first.');
  }
  private async sit(tx: Sql, id: string, me: string, buyIn = 0) {
    if (buyIn && await playPoints(tx, me) < buyIn) throw conflict('few_points', 'You do not have enough play points for this table.');
    try {
      await tx.query(`INSERT INTO game_players (session_id, user_id, seat) SELECT $1, $2, (SELECT min(n) FROM generate_series(0, 11) n WHERE n NOT IN (SELECT seat FROM game_players WHERE session_id = $1))
        ON CONFLICT (session_id, user_id) DO UPDATE SET active = true, left_at = NULL`, [id, me]);
    } catch (e) {
      if (isDuplicate(e, 'game_players_one_table')) throw conflict('at_a_table', 'You are already at a table. Leave it first.');
      throw e;
    }
  }
  private async make(tx: Sql, me: string, p: Pick & { roomId?: string }, auto: boolean, now: number) {
    const id = (await tx.one(
      `INSERT INTO game_sessions (game_key, mode, language, room_id, max_players, created_by, state, deadline) VALUES ($1,$2,$3,$4,$5,$6,$7,to_timestamp($8::float8 / 1000)) RETURNING id`,
      [p.game, p.mode, p.language, p.roomId ?? null, sizeOf(p.game, p.mode).max, me, { auto }, now + WAIT_MS]))!.id as string;
    await this.sit(tx, id, me, sizeOf(p.game, p.mode).buyIn);
    return id;
  }
  async open(me: string, p: z.output<typeof open>) {
    const { id, person } = await this.db.tx(async (tx) => {
      await this.playable(tx, p);
      if (p.roomId) await this.inRoom(tx, p.roomId, me);
      return { id: await this.make(tx, me, p, false, Date.now()), person: await tx.one(`SELECT ${PERSON} AS person FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [me]) };
    });
    // Everybody in the room hears about the new table.
    if (p.roomId) await this.live.publish([{ roomId: p.roomId, event: { type: 'game_table', id, game: p.game, mode: p.mode, person: person!.person } }]);
    return this.view(id, me);
  }
  /** Joins the oldest table of quick play, or opens one. It starts by itself shortly after the second player. */
  async quick(me: string, p: Pick) {
    const id = await this.db.tx(async (tx) => {
      await this.playable(tx, p);
      // One at a time, so that two people pressing together meet at one table.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('quick:' || $1, 0))`, [`${p.game}:${p.mode}`]);
      const free = await tx.one(
        `SELECT s.id FROM game_sessions s WHERE s.status = 'waiting' AND s.room_id IS NULL AND (s.state->>'auto')::boolean AND s.game_key = $2 AND s.mode = $3 AND ($4::text IS NULL OR s.language = $4)
           AND (SELECT count(*) FROM game_players g WHERE g.session_id = s.id AND g.active) BETWEEN 1 AND s.max_players - 1
           AND NOT EXISTS (SELECT 1 FROM game_players g WHERE g.session_id = s.id AND (g.user_id = $1 OR ${BLOCKS('g.user_id', '$1::uuid')})) ORDER BY s.created_at LIMIT 1`,
        [me, p.game, p.mode, isQuiz(p.game) ? p.language : null]);
      return (free?.id as string | undefined) ?? await this.make(tx, me, p, true, Date.now());
    });
    try { return await this.join(id, me); } catch (e) {
      // The table filled up or closed in between.
      if (e instanceof AppError && ['game_full', 'game_started', 'not_found'].includes(e.code)) throw conflict('game_started', 'That table has just started. Please try again.');
      throw e;
    }
  }

  async join(id: string, me: string) {
    return this.change(id, me, async (t) => {
      if (t.players.some((p) => p.user_id === me && p.active)) return;
      if (t.row.status !== 'waiting') throw conflict('game_started', 'This game has already started.');
      const here = t.players.filter((p) => p.active);
      if (here.length >= t.row.max_players) throw conflict('game_full', 'This table is full.');
      if (t.row.room_id) await this.inRoom(t.tx, t.row.room_id, me);
      for (const p of here) await mayContact(t.tx, me, p.user_id);
      await this.sit(t.tx, id, me, sizeOf(t.row.game_key, t.row.mode).buyIn);
      const n = here.length + 1;
      if (!t.saved.auto || n < Math.max(2, sizeOf(t.row.game_key, t.row.mode).min)) return;
      if (n >= t.row.max_players) { t.players = await this.playersOf(t.tx, id); await this.start(t); }
      else if (n === 2) t.row.ends = t.now + GATHER_MS;
    });
  }
  /** The player on the first seat starts the game. Trivia and word games can also be played alone, for practice. */
  begin(id: string, me: string) {
    return this.change(id, me, async (t) => {
      this.mustSit(t, me);
      if (t.row.status !== 'waiting') return;
      const here = t.players.filter((p) => p.active);
      if (here[0].user_id !== me) throw forbidden('not_table_host', 'Only the player who opened the table can start.');
      if (here.length < sizeOf(t.row.game_key, t.row.mode).min) throw conflict('few_players', 'Another player is needed.');
      await this.start(t);
    });
  }
  leave(id: string, me: string) {
    return this.change(id, null, async (t) => {
      if (t.row.status === 'finished' || t.row.status === 'cancelled' || !t.players.some((p) => p.user_id === me && p.active)) return;
      await this.remove(t, me);
    });
  }
  play(id: string, me: string, m: z.output<typeof move>) {
    return this.change(id, me, async (t) => {
      this.mustSit(t, me);
      if (t.row.status !== 'playing') throw conflict('game_not_running', 'This game is not running.');
      const engine = turnEngine(t.row), c = ctx(t.now);
      t.saved.core = engine ? engine.move(t.saved.core!, me, m, c) : answer(t.saved.core as QuizState, me, m as QuizMove, c);
      t.saved.missed = { ...t.saved.missed, [me]: 0 };
      await this.record(t, me, m);
      await this.after(t);
    });
  }
  async invite(id: string, me: string, other: string) {
    await this.db.tx(async (tx) => {
      const s = await tx.one(`SELECT s.game_key, s.room_id FROM game_sessions s JOIN game_players g ON g.session_id = s.id AND g.user_id = $2 AND g.active WHERE s.id = $1 AND s.status = 'waiting'`, [id, me]);
      if (!s) throw conflict('game_started', 'This table is no longer waiting for players.');
      if (s.room_id) throw conflict('room_table', 'Only people in the room can join this table.');
      if (!(await areFriends(tx, me, other))) throw forbidden('friends_only', 'You can invite only your friends.');
      const who = await nameOf(tx, me);
      await notifyOnce(tx, other, 'game_invite', { en: { title: who, body: 'invites you to a game.' }, ur: { title: who, body: 'آپ کو گیم کھیلنے کی دعوت دے رہے ہیں۔' } }, { gameId: id });
    });
  }

  // ---- The server's own part

  /** Starts gathered tables, closes forgotten ones, moves for people whose time is over. Safe on several servers at once. */
  async tick(now = Date.now()) {
    const due = await this.db.query(`SELECT id FROM game_sessions WHERE status IN ('waiting','playing') AND deadline <= to_timestamp($1::float8 / 1000) ORDER BY deadline LIMIT 200`, [now]);
    for (let i = 0; i < due.length; i += 10) {
      await Promise.all(due.slice(i, i + 10).map(({ id }) => this.change(id, null, (t) => this.late(t), now).catch((e: Error) => this.log.error(`${id} ${e.message}`))));
    }
  }
  private async late(t: Table) {
    if (!['waiting', 'playing'].includes(t.row.status) || +t.row.deadline > t.now) return;
    if (t.row.status === 'waiting') {
      const here = t.players.filter((p) => p.active);
      if (t.saved.auto && here.length >= 2) return this.start(t);
      return this.close(t, 'cancelled');
    }
    const engine = turnEngine(t.row), c = ctx(t.now);
    if (!engine) { t.saved.core = advance(t.saved.core as QuizState, c); return this.after(t); }
    const who = t.saved.core!.players[t.saved.core!.turn], missed = (t.saved.missed?.[who] ?? 0) + 1;
    t.saved.missed = { ...t.saved.missed, [who]: missed };
    if (missed >= MISSES) return this.remove(t, who);
    // Plays the whole turn, for example the roll and the token.
    for (let n = 0; n < 30 && !t.saved.core!.over && t.saved.core!.players[t.saved.core!.turn] === who; n++) {
      const m = engine.auto(t.saved.core!) as object;
      t.saved.core = engine.move(t.saved.core!, who, m, c);
      await this.record(t, who, m, true);
      if ((m as { t: string }).t === 'pack') break; // the next hand may begin with the same player
    }
    await this.after(t);
  }

  private async start(t: Table) {
    const { game_key: game, mode } = t.row as { game_key: Game; mode: string }, config = await this.playable(t.tx, { game, mode }), c = ctx(t.now);
    const engine = turnEngine(t.row);
    if (engine?.buyIn && !await this.collect(t, engine.buyIn)) return;
    const players = t.players.filter((p) => p.active).map((p) => p.user_id as string);
    if (engine) t.saved = { core: engine.init(players, c), config };
    else t.saved = { config, core: startQuiz(players, await this.questions(t.tx, game, mode, t.row.language, config.questions!, players), { seconds: config.seconds, perCorrect: config.perCorrect!, speedBonus: config.speedBonus! }, c) };
    t.row.status = 'playing';
    await t.tx.query('UPDATE game_sessions SET started_at = now() WHERE id = $1', [t.row.id]);
    await this.after(t);
  }
  /** Takes the play points to the table. Who has used them elsewhere in the meantime loses the seat; false: too few are left to start. */
  private async collect(t: Table, amount: number) {
    const here = t.players.filter((p) => p.active), able: Row[] = [];
    for (const p of [...here].sort((a, b) => (a.user_id < b.user_id ? -1 : 1))) if (await playPoints(t.tx, p.user_id, true) >= amount) able.push(p);
    for (const p of here) if (!able.includes(p)) { await this.remove(t, p.user_id); p.active = false; }
    if (able.length < sizeOf(t.row.game_key, t.row.mode).min) { if (t.row.status === 'waiting') t.row.ends = t.now + WAIT_MS; return false; }
    for (const p of able) await postPlay(t.tx, p.user_id, -amount, 'buy_in', t.row.game_key, t.row.id);
    return true;
  }
  /** Gives players what they hold at the end, or when they leave. Once each. */
  private async cashOut(t: Table, who: string[]) {
    const core = t.saved.core!, engine = turnEngine(t.row);
    if (!engine?.buyIn) return;
    const stacks = engine.score(core)!, paid = t.saved.paidOut ?? [];
    for (const p of who.filter((x) => !paid.includes(x)).sort()) { const n = stacks[core.players.indexOf(p)]; if (n > 0) await postPlay(t.tx, p, n, 'cash_out', t.row.game_key, t.row.id); }
    t.saved.paidOut = [...new Set([...paid, ...who])];
  }
  /** Random ones, first those these players have not just seen. */
  private async questions(tx: Sql, game: Game, mode: string, lang: string, n: number, players: string[]) {
    const [low, high] = LEVELS[mode as keyof typeof LEVELS];
    const rows = await tx.query(
      `WITH seen AS (SELECT DISTINCT (q->>'id')::uuid AS id FROM (SELECT DISTINCT s.id, s.state, s.created_at FROM game_players g JOIN game_sessions s ON s.id = g.session_id
           WHERE g.user_id = ANY($5) AND s.game_key = $1 AND s.status IN ('playing','finished') ORDER BY s.created_at DESC LIMIT 6) r, jsonb_array_elements(r.state->'core'->'questions') q)
       SELECT id, question, choices, answer FROM game_questions WHERE game_key = $1 AND language = $2 AND difficulty BETWEEN $3 AND $4 AND active ORDER BY id IN (SELECT id FROM seen), random() LIMIT $6`, [game, lang, low, high, players, n]);
    if (rows.length < n) throw conflict('few_questions', 'There are not enough questions for this choice yet.');
    return rows as { id: string; question: string; choices: string[]; answer: string }[];
  }
  private mustSit(t: Table, me: string) { if (!t.players.some((p) => p.user_id === me && p.active)) throw forbidden('not_at_table', 'You are not at this table.'); }
  private record(t: Table, user: string | null, m: object, automatic = false) {
    const rolled = (m as { t: string }).t === 'roll' ? { dice: Number((t.saved.core as unknown as { last: string }).last.split(':').at(-1)) } : {};
    return t.tx.query('INSERT INTO game_moves (session_id, user_id, automatic, move, at) VALUES ($1,$2,$3,$4,to_timestamp($5::float8 / 1000))', [t.row.id, user, automatic, { ...m, ...rolled }, t.now]);
  }
  /** Takes somebody from the table. The others play on while at least two are left; a quiz goes on even for one. */
  private async remove(t: Table, who: string) {
    if (t.row.status === 'waiting') {
      await t.tx.query('DELETE FROM game_players WHERE session_id = $1 AND user_id = $2', [t.row.id, who]);
      const left = t.players.filter((p) => p.active && p.user_id !== who).length;
      if (!left) return this.close(t, 'cancelled');
      if (t.saved.auto && left < 2) t.row.ends = t.now + WAIT_MS;
      return;
    }
    const engine = turnEngine(t.row), c = ctx(t.now), core = t.saved.core!;
    const his = engine ? core.players[core.turn] === who : false;
    t.saved.core = engine ? engine.drop(core, who, c) : dropQuiz(core as QuizState, who, c);
    await t.tx.query('UPDATE game_players SET active = false, left_at = now() WHERE session_id = $1 AND user_id = $2', [t.row.id, who]);
    await this.record(t, who, { t: 'left' });
    if (!t.saved.core.over) await this.cashOut(t, [who]);
    // Somebody else leaving gives the player whose turn it is no extra time.
    await this.after(t, !engine || his || t.saved.core.over);
  }
  /** After every change of the game itself: the next deadline, or the end. */
  private async after(t: Table, renew = true) {
    const core = t.saved.core!;
    if (core.over) return this.finish(t);
    if (!renew) return;
    const s = t.saved.config!.seconds * 1000;
    t.row.ends = isQuiz(t.row.game_key) ? quizEnds(core as QuizState) : t.now + (t.row.mode === 'truth' ? s * 4 : s);
  }
  private async finish(t: Table) {
    await this.cashOut(t, t.saved.core!.players);
    const core = t.saved.core!, scores = isQuiz(t.row.game_key) ? (core as QuizState).scores : turnEngine(t.row)!.score(core), stay = playing(core);
    const real = new Map((await t.tx.query('SELECT user_id, count(*)::int AS n FROM game_moves WHERE session_id = $1 AND NOT automatic AND move->>\'t\' <> \'left\' GROUP BY 1', [t.row.id])).map((r) => [r.user_id as string, r.n as number]));
    const played = (p: string) => (real.get(p) ?? 0) >= REAL_MOVES, counts = core.players.filter(played).length >= 2;
    for (const [i, p] of core.players.entries()) {
      if (!scores) break;
      const place = stay.includes(p) ? 1 + core.players.filter((q, j) => stay.includes(q) && scores[j] > scores[i]).length : null;
      let points = counts && played(p) && place && (scores[i] > 0 || !isQuiz(t.row.game_key)) ? t.saved.config!.points[place - 1] ?? 0 : 0;
      if (points) {
        const today = (await t.tx.one(`SELECT count(*)::int AS n FROM game_players g JOIN game_sessions s ON s.id = g.session_id
          WHERE g.user_id = $1 AND g.points > 0 AND s.game_key = $2 AND s.finished_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'`, [p, t.row.game_key]))!.n as number;
        if (today >= t.saved.config!.dailyCounted) points = 0;
      }
      await t.tx.query('UPDATE game_players SET score = $3, place = $4, points = $5 WHERE session_id = $1 AND user_id = $2', [t.row.id, p, scores[i], place, points]);
    }
    await this.close(t, 'finished');
  }
  private async close(t: Table, status: 'finished' | 'cancelled') {
    t.row.status = status;
    t.row.ends = null;
    await t.tx.query('UPDATE game_players SET active = false WHERE session_id = $1 AND active', [t.row.id]);
    await t.tx.query('UPDATE game_sessions SET finished_at = now() WHERE id = $1', [t.row.id]);
  }
  /** An administrator ends a running or waiting table. Nobody gets points; play points brought to a running table are given back. */
  async stop(tx: Sql, id: string): Promise<{ status: string; out: Outgoing[] }> {
    const row = await tx.one('SELECT * FROM game_sessions WHERE id = $1 FOR UPDATE', [id]);
    if (!row) throw notFound('Match');
    if (!['waiting', 'playing'].includes(row.status)) throw conflict('match_over', 'This match is already over.');
    const t: Table = { tx, row, saved: row.state, players: await this.playersOf(tx, id), now: Date.now() };
    const people = t.players.filter((p) => p.active).map((p) => p.user_id as string), before = row.status as string;
    const buyIn = turnEngine(row)?.buyIn;
    if (buyIn && before === 'playing') for (const p of t.saved.core!.players.filter((x) => !t.saved.paidOut?.includes(x)).sort()) await postPlay(tx, p, buyIn, 'refund', row.game_key, id);
    await this.close(t, 'cancelled');
    await tx.query(`UPDATE game_sessions SET status = 'cancelled', deadline = NULL, version = version + 1 WHERE id = $1`, [id]);
    return { status: before, out: await this.outgoing(tx, id, people) };
  }

  private playersOf(sql: Sql, id: string) {
    return sql.query(`SELECT g.*, ${PERSON} AS person FROM game_players g JOIN users u ON u.id = g.user_id JOIN profiles p ON p.user_id = u.id WHERE g.session_id = $1 ORDER BY g.seat`, [id]);
  }
  /** Every change to a table: one at a time, saved whole or not at all, then sent to the phones of the players. */
  private async change(id: string, me: string | null, fn: (t: Table) => Promise<void>, now?: number) {
    const out = await this.db.tx(async (tx) => {
      const row = await tx.one('SELECT * FROM game_sessions WHERE id = $1 FOR UPDATE', [id]);
      if (!row) throw notFound('Table');
      const t: Table = { tx, row, saved: row.state as Saved, players: await this.playersOf(tx, id), now: now ?? Date.now() }, before = t.players.map((p) => p.user_id as string);
      try { await fn(t); } catch (e) {
        if (e instanceof IllegalMove) throw bad('illegal_move', e.message);
        throw e;
      }
      await tx.query(
        `UPDATE game_sessions SET status = $2, state = $3, version = version + 1, deadline = CASE WHEN $4::boolean THEN to_timestamp($5::float8 / 1000) ELSE deadline END WHERE id = $1`,
        [id, row.status, t.saved, row.ends !== undefined, row.ends ?? null]);
      return this.outgoing(tx, id, before);
    });
    await this.live.publish(out);
    return me ? this.view(id, me) : null;
  }
  /** Each player gets their own view: hands and answers of others are never sent. */
  private async outgoing(tx: Sql, id: string, also: string[]): Promise<Outgoing[]> {
    const { row, players } = await this.read(tx, id);
    return [...new Set([...players.map((p) => p.user_id as string), ...also])].map((u) => ({ users: [u], event: { type: 'game', table: this.show(row, players, u) } }));
  }
  private async read(sql: Sql, id: string) {
    const row = await sql.one('SELECT * FROM game_sessions WHERE id = $1', [id]);
    if (!row) throw notFound('Table');
    return { row, players: await this.playersOf(sql, id) };
  }
  async view(id: string, me: string) {
    const { row, players } = await this.read(this.db, id);
    // A waiting table can be looked at before joining it.
    if (!players.some((p) => p.user_id === me) && row.status !== 'waiting') throw notFound('Table');
    return this.show(row, players, me);
  }
  private show(row: Row, players: Row[], me: string) {
    const saved = row.state as Saved, core = saved.core, engine = turnEngine(row), size = sizeOf(row.game_key, row.mode), over = row.status === 'finished';
    const waiting = players.filter((p) => p.active);
    return {
      id: row.id as string, version: row.version as number, game: row.game_key as Game, mode: row.mode as string, language: row.language as string, status: row.status as string, roomId: row.room_id as string | null,
      min: size.min, max: row.max_players as number, buyIn: size.buyIn ?? null, startsByItself: row.status === 'waiting' && !!saved.auto, hostId: (row.status === 'waiting' ? waiting[0]?.user_id ?? null : null) as string | null,
      remainingMs: row.deadline && ['waiting', 'playing'].includes(row.status) ? Math.max(0, +row.deadline - Date.now()) : null, voided: !!row.voided_at,
      players: players.map((p) => ({ person: p.person, seat: p.seat as number, out: core ? core.out.includes(p.user_id) : false, place: over ? p.place as number | null : null, points: over ? p.points as number : null, score: over ? p.score as number : null })),
      sitting: players.some((p) => p.user_id === me && p.active),
      state: !core ? null : engine ? engine.view(core) : quizView(core as QuizState, me), hand: core && engine ? engine.hand(core, me) : null, secret: core && engine?.secret ? engine.secret(core, me) : null,
    };
  }
}

/** Part of deleting an account: leaves tables that wait. A running game removes the person when their time is over. */
export const forgetGames = (tx: Sql, userId: string) => tx.query(`DELETE FROM game_players g USING game_sessions s WHERE g.user_id = $1 AND g.active AND s.id = g.session_id AND s.status = 'waiting'`, [userId]);

const id = { schema: z.uuid() }, inRoom = z.object({ roomId: z.uuid().optional() }), guest = z.object({ userId: z.uuid() }).strict();

/** Games give points for the rankings, never coins. All rules, dice and cards are decided on the server. */
@ApiTags('Games') @ApiBearerAuth()
@Controller('v1/games')
export class GamesController {
  constructor(@Inject(Games) private readonly games: Games, @Inject(Limiter) private readonly limiter: Limiter) {}
  /** The games that are open, and the table I sit at. */
  @Get() @UserOnly()
  home(@Me() me: UserCtx) { return this.games.home(me.id); }
  @Get('tables') @UserOnly()
  tables(@Me() me: UserCtx, @Query({ schema: inRoom }) q: z.output<typeof inRoom>) { return this.games.tables(me.id, q.roomId); }
  /** My last 50 games. */
  @Get('history') @UserOnly()
  history(@Me() me: UserCtx) { return this.games.history(me.id); }
  /** With a roomId the table is only for people in that room. */
  @Post('tables') @UserOnly()
  async open(@Me() me: UserCtx, @Body({ schema: open }) b: z.output<typeof open>) {
    await this.limiter.hit(`table:${me.id}`, 60, 3600);
    return this.games.open(me.id, b);
  }
  @Post('quick') @UserOnly() @HttpCode(200)
  async quick(@Me() me: UserCtx, @Body({ schema: pick }) b: Pick) {
    await this.limiter.hit(`table:${me.id}`, 60, 3600);
    return this.games.quick(me.id, b);
  }
  /** The table as I may see it. The same arrives on my own live connection as {"type": "game", "table"} after every change; keep the highest `version`. */
  @Get('tables/:id') @UserOnly()
  view(@Me() me: UserCtx, @Param('id', id) table: string) { return this.games.view(table, me.id); }
  @Post('tables/:id/join') @UserOnly() @HttpCode(200)
  join(@Me() me: UserCtx, @Param('id', id) table: string) { return this.games.join(table, me.id); }
  @Post('tables/:id/start') @UserOnly() @HttpCode(200)
  start(@Me() me: UserCtx, @Param('id', id) table: string) { return this.games.begin(table, me.id); }
  @Post('tables/:id/leave') @UserOnly() @HttpCode(204)
  async leave(@Me() me: UserCtx, @Param('id', id) table: string) { await this.games.leave(table, me.id); }
  @Post('tables/:id/move') @UserOnly() @HttpCode(200)
  move(@Me() me: UserCtx, @Param('id', id) table: string, @Body({ schema: move }) b: z.output<typeof move>) { return this.games.play(table, me.id, b); }
  /** Sends a friend a message with this table. */
  @Post('tables/:id/invite') @UserOnly() @HttpCode(204)
  async invite(@Me() me: UserCtx, @Param('id', id) table: string, @Body({ schema: guest }) b: z.output<typeof guest>) {
    await this.limiter.hit(`gameinvite:${me.id}`, 60, 3600);
    await this.games.invite(table, me.id, b.userId);
  }
}
