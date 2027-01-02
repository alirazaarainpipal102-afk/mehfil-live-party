import { Body, Controller, Get, HttpCode, Inject, Injectable, Logger, Param, Post, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { linePays, LINES, lineWins, ROUND_GAMES, ROUND_KEYS, spin, type Drawn, type RoundGame, type RoundKey } from './chance.js';
import { LINE_CONFIG, POINTS_CONFIG, ROUND_CONFIG } from './config.js';
import { playPoints, postPlay } from './play-points.js';

/** How long the result is shown before the next round opens. */
export const SHOW_MS = 9000;
const TICK_MS = 1000, PAST = 12;
const TODAY = `(now() AT TIME ZONE 'Asia/Karachi')::date`;
const rng = (n: number) => randomInt(n);
const roundKey = z.enum(ROUND_KEYS);
export const PLAY_KEYS = [...ROUND_KEYS, 'dawat_line'] as const;
export const playParam = z.enum(PLAY_KEYS);
export type PlayKey = (typeof PLAY_KEYS)[number];
export const playConfig = (g: PlayKey, saved: unknown) => (g === 'dawat_line' ? { seconds: null, ...LINE_CONFIG.parse(saved ?? {}) } : ROUND_CONFIG.parse(saved ?? {}));
export const chances = (g: PlayKey) => (g === 'dawat_line' ? linePays : (ROUND_GAMES[g] as RoundGame).spots);
const amount = z.number().int().min(1).max(1_000_000);
const bet = z.object({ number: z.number().int().positive(), spot: z.string().max(20), amount, requestId: z.uuid() }).strict();
const line = z.object({ /** Play points on each line. */ amount, lines: z.number().int().min(1).max(LINES.length), requestId: z.uuid() }).strict();

/** Games of chance for play points. Rounds run by the clock and are the same for everybody; a result is drawn only after the last choice was taken. */
@Injectable()
export class Play implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Play');
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.tick().catch((e: Error) => this.log.error(e.message)).finally(() => { this.running = undefined; }); }, TICK_MS);
    this.timer.unref();
  }
  async onModuleDestroy() { clearInterval(this.timer); await this.running; }

  private async settings(sql: Sql, g: PlayKey) {
    const r = (await sql.one('SELECT enabled, config FROM games WHERE key = $1', [g]))!;
    return { enabled: r.enabled as boolean, ...playConfig(g, r.config) };
  }
  private async open(sql: Sql, g: PlayKey) {
    const s = await this.settings(sql, g);
    if (!s.enabled) throw conflict('game_closed', 'This game is closed at the moment.');
    return s;
  }
  async home(me: string) {
    const [rows, balance, day] = await Promise.all([this.db.query('SELECT key, enabled, config FROM games'), playPoints(this.db, me),
      this.db.one(`SELECT EXISTS (SELECT 1 FROM play_entries WHERE user_id = $1 AND kind = 'daily' AND reference = ${TODAY}::text) AS taken, (${TODAY} + 1)::timestamp AT TIME ZONE 'Asia/Karachi' AS next`, [me])]);
    const of = (k: string) => rows.find((r) => r.key === k)!;
    return {
      balance, daily: { amount: POINTS_CONFIG.parse(of('play_points').config ?? {}).daily, taken: day!.taken as boolean, nextAt: day!.next as Date },
      games: PLAY_KEYS.filter((g) => of(g).enabled).map((g) => ({ game: g, ...playConfig(g, of(g).config) })),
    };
  }
  /** Free, once a day in Pakistan time. Asking again changes nothing. */
  async daily(me: string) {
    await this.db.tx(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`play:${me}`]);
      const day = (await tx.one(`SELECT ${TODAY}::text AS d`))!.d as string;
      if (await tx.one(`SELECT 1 FROM play_entries WHERE user_id = $1 AND kind = 'daily' AND reference = $2`, [me, day])) return;
      const { config } = (await tx.one(`SELECT config FROM games WHERE key = 'play_points'`))!;
      await postPlay(tx, me, POINTS_CONFIG.parse(config ?? {}).daily, 'daily', 'play_points', day);
    });
    return this.home(me);
  }
  history(me: string) {
    return this.db.query('SELECT id, kind, game_key AS game, amount, balance_after AS "balanceAfter", created_at AS "createdAt" FROM play_entries WHERE user_id = $1 ORDER BY id DESC LIMIT 50', [me]);
  }

  // ---- Rounds

  private clock(seconds: number, now: number) {
    const whole = seconds * 1000 + SHOW_MS, number = Math.floor(now / whole) * whole;
    return { number, closes: number + seconds * 1000, next: number + whole };
  }
  async round(g: RoundKey, me: string, now = Date.now()) {
    const s = await this.open(this.db, g), c = this.clock(s.seconds!, now);
    let row = await this.db.one('SELECT closes_at, result FROM play_rounds WHERE game_key = $1 AND number = $2', [g, c.number]);
    // Changed settings do not move the end of a round that already has stakes.
    const closes = row ? +row.closes_at : c.closes, over = now >= closes;
    if (over && !row?.result) row = { ...row, result: await this.settle(g, c.number, closes) };
    const [balance, sums, past] = await Promise.all([
      playPoints(this.db, me),
      this.db.query('SELECT spot, sum(amount)::bigint AS total, coalesce(sum(amount) FILTER (WHERE user_id = $3), 0)::bigint AS mine, coalesce(sum(won) FILTER (WHERE user_id = $3), 0)::bigint AS won FROM play_bets WHERE game_key = $1 AND number = $2 GROUP BY 1', [g, c.number, me]),
      this.db.query(`SELECT result->'win'->>0 AS win FROM play_rounds WHERE game_key = $1 AND number < $2 AND result IS NOT NULL ORDER BY number DESC LIMIT ${PAST}`, [g, c.number]),
    ]);
    const result = over ? (row!.result as Drawn) : null, by = (k: 'total' | 'mine') => Object.fromEntries(sums.filter((x) => x[k] > 0).map((x) => [x.spot, x[k] as number]));
    return {
      game: g, number: c.number, phase: over ? 'result' : 'open', remainingMs: Math.max(0, (over ? c.next : closes) - now), seconds: over ? SHOW_MS / 1000 : s.seconds!, minBet: s.minBet, maxRound: s.maxRound,
      spots: (ROUND_GAMES[g] as RoundGame).spots, totals: by('total'), mine: by('mine'), result, won: over ? sums.reduce((n, x) => n + (x.won as number), 0) : null, balance, past: past.map((p) => p.win as string),
    };
  }
  async bet(g: RoundKey, me: string, b: z.output<typeof bet>, now?: number) {
    await this.db.tx(async (tx) => {
      const s = await this.open(tx, g);
      if (!(ROUND_GAMES[g] as RoundGame).spots.some((x) => x.id === b.spot)) throw bad('invalid_input', 'There is no such place.');
      // One at a time for each person: a repeated request and the limit are checked safely.
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`play:${me}`]);
      if (await tx.one('SELECT 1 FROM play_bets WHERE user_id = $1 AND request_id = $2', [me, b.requestId])) return;
      const over = () => conflict('round_over', 'This round is over. Wait for the next one.');
      if (this.clock(s.seconds!, now ?? Date.now()).number !== b.number) throw over();
      await tx.query('INSERT INTO play_rounds (game_key, number, closes_at) VALUES ($1, $2, to_timestamp($3::float8 / 1000)) ON CONFLICT DO NOTHING', [g, b.number, b.number + s.seconds! * 1000]);
      // Drawing the result waits for this lock, so no choice can come in after or while it is drawn.
      const r = (await tx.one('SELECT closes_at, settled_at FROM play_rounds WHERE game_key = $1 AND number = $2 FOR SHARE', [g, b.number]))!;
      if (r.settled_at || (now ?? Date.now()) >= +r.closes_at) throw over();
      if (b.amount < s.minBet) throw bad('invalid_input', `The least is ${s.minBet}.`);
      const used = (await tx.one('SELECT coalesce(sum(amount), 0)::bigint AS n FROM play_bets WHERE game_key = $1 AND number = $2 AND user_id = $3', [g, b.number, me]))!.n as number;
      if (used + b.amount > s.maxRound) throw conflict('round_limit', `One person can use at most ${s.maxRound} play points in a round.`);
      await this.take(tx, me, b.amount, g, b.requestId);
      await tx.query('INSERT INTO play_bets (game_key, number, user_id, request_id, spot, amount) VALUES ($1,$2,$3,$4,$5,$6)', [g, b.number, me, b.requestId, b.spot, b.amount]);
    });
    return this.round(g, me, now);
  }
  private async take(tx: Sql, me: string, n: number, g: PlayKey, reference: string) {
    if (await playPoints(tx, me, true) < n) throw conflict('few_points', 'You do not have enough play points.');
    return postPlay(tx, me, -n, 'bet', g, reference);
  }
  /** Draws the result once and pays the winners in the same step. Safe on several servers at once. */
  private settle(g: RoundKey, number: number, closes: number): Promise<Drawn> {
    return this.db.tx(async (tx) => {
      await tx.query('INSERT INTO play_rounds (game_key, number, closes_at) VALUES ($1, $2, to_timestamp($3::float8 / 1000)) ON CONFLICT DO NOTHING', [g, number, closes]);
      const r = (await tx.one('SELECT result FROM play_rounds WHERE game_key = $1 AND number = $2 FOR UPDATE', [g, number]))!;
      if (r.result) return r.result as Drawn;
      const game = ROUND_GAMES[g] as RoundGame, drawn = game.draw(rng), pays = drawn.win.map((w) => game.spots.find((x) => x.id === w)!.pay);
      await tx.query('UPDATE play_bets b SET won = coalesce((SELECT b.amount * w.pay / 100 FROM unnest($3::text[], $4::bigint[]) w(spot, pay) WHERE w.spot = b.spot), 0) WHERE game_key = $1 AND number = $2', [g, number, drawn.win, pays]);
      await tx.query(`INSERT INTO play_entries (user_id, amount, balance_after, kind, game_key, reference)
        SELECT user_id, sum(won), 0, 'win', $1, $1 || ':' || $2::bigint FROM play_bets WHERE game_key = $1 AND number = $2 GROUP BY user_id HAVING sum(won) > 0 ORDER BY user_id`, [g, number]);
      await tx.query('UPDATE play_rounds SET result = $3, settled_at = now() WHERE game_key = $1 AND number = $2', [g, number, drawn]);
      return drawn;
    });
  }
  /** Pays out rounds whose players have already closed the app. */
  async tick(now = Date.now()) {
    const due = await this.db.query('SELECT game_key, number, closes_at FROM play_rounds WHERE settled_at IS NULL AND closes_at <= to_timestamp($1::float8 / 1000) ORDER BY closes_at LIMIT 100', [now]);
    for (const r of due) await this.settle(r.game_key, r.number, +r.closes_at).catch((e: Error) => this.log.error(`${r.game_key} ${r.number} ${e.message}`));
  }

  // ---- Greedy Dawat Line

  async lineView(me: string) {
    const s = await this.open(this.db, 'dawat_line');
    return { minBet: s.minBet, maxRound: s.maxRound, lines: LINES, pays: linePays, balance: await playPoints(this.db, me) };
  }
  spin(me: string, b: z.output<typeof line>) {
    return this.db.tx(async (tx) => {
      const s = await this.open(tx, 'dawat_line'), total = b.amount * b.lines;
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`play:${me}`]);
      const before = await tx.one('SELECT amount, lines, grid, won FROM play_spins WHERE user_id = $1 AND request_id = $2', [me, b.requestId]);
      if (before) return { grid: before.grid as string[], wins: lineWins(before.grid, before.lines), won: before.won as number, balance: await playPoints(tx, me) };
      if (b.amount < s.minBet) throw bad('invalid_input', `The least is ${s.minBet}.`);
      if (total > s.maxRound) throw conflict('round_limit', `One person can use at most ${s.maxRound} play points in a round.`);
      let balance = await this.take(tx, me, total, 'dawat_line', b.requestId);
      const grid = spin(rng), wins = lineWins(grid, b.lines), won = wins.reduce((n, w) => n + w.times * b.amount, 0);
      if (won) balance = await postPlay(tx, me, won, 'win', 'dawat_line', b.requestId);
      await tx.query('INSERT INTO play_spins (user_id, request_id, amount, lines, grid, won) VALUES ($1,$2,$3,$4,$5,$6)', [me, b.requestId, b.amount, b.lines, JSON.stringify(grid), won]);
      return { grid, wins, won, balance };
    });
  }
}

const roundParam = { schema: roundKey };
/** Games of chance with free play points. Play points come once a day and cannot be bought, sent, exchanged or withdrawn. */
@ApiTags('Play points') @ApiBearerAuth()
@Controller('v1/play')
export class ChanceController {
  constructor(@Inject(Play) private readonly play: Play, @Inject(Limiter) private readonly limiter: Limiter) {}
  @Get() @UserOnly()
  home(@Me() me: UserCtx) { return this.play.home(me.id); }
  @Post('daily') @UserOnly() @HttpCode(200)
  daily(@Me() me: UserCtx) { return this.play.daily(me.id); }
  /** My last 50 changes of play points. */
  @Get('history') @UserOnly()
  history(@Me() me: UserCtx) { return this.play.history(me.id); }
  /** The round that runs now, with the chance and the pay of every place. `pay` is in hundredths of the stake, the stake included. */
  @Get('rounds/:game') @UserOnly()
  round(@Me() me: UserCtx, @Param('game', roundParam) g: RoundKey) { return this.play.round(g, me.id); }
  /** The same requestId counts once. */
  @Post('rounds/:game/bets') @UserOnly() @HttpCode(200)
  async bet(@Me() me: UserCtx, @Param('game', roundParam) g: RoundKey, @Body({ schema: bet }) b: z.output<typeof bet>) {
    await this.limiter.hit(`play:${me.id}`, 150, 60);
    return this.play.bet(g, me.id, b);
  }
  @Get('line') @UserOnly()
  line(@Me() me: UserCtx) { return this.play.lineView(me.id); }
  @Post('line') @UserOnly() @HttpCode(200)
  async spin(@Me() me: UserCtx, @Body({ schema: line }) b: z.output<typeof line>) {
    await this.limiter.hit(`play:${me.id}`, 150, 60);
    return this.play.spin(me.id, b);
  }
}
