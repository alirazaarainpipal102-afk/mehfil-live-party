import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, isDuplicate, type Row, type Sql } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { text } from '../common/text.js';
import { DECOR, decorKind } from '../content/store.js';
import { BlindBox, RESULT } from '../games/blind-box.js';
import { LINE_CONFIG, POINTS_CONFIG, ROUND_CONFIG, CONFIG_OF, configOf, gameParam, GAMES, MODES, type Game } from '../games/config.js';
import { Games, sizeOf } from '../games/games.js';
import { chances, PLAY_KEYS, playConfig, playParam, type PlayKey } from '../games/play.js';
import { plain } from '../games/quiz.js';
import { Live } from '../rooms/live.js';
import { audit } from './audit.js';

const uuid = { schema: z.uuid() }, reason = z.string().trim().min(5).max(500), why = z.object({ reason }).strict(), PAGE = 25;
const page = z.coerce.number().int().min(1).max(10_000).default(1);
const settings = z.object({ enabled: z.boolean(), config: z.unknown() }).strict();
const language = z.enum(['en', 'ur']), difficulty = z.number().int().min(1).max(5);
const quizGame = z.enum(['trivia', 'word']);
const question = z.object({ game: quizGame, language, difficulty, question: text(3, 300), choices: z.array(text(1, 100)).max(4), answer: text(1, 100), active: z.boolean().default(true) }).strict()
  .superRefine((q, c) => {
    const no = (message: string) => c.addIssue({ code: 'custom', message });
    if (q.game === 'trivia') {
      if (q.choices.length < 2) no('trivia needs 2 to 4 answers to choose from');
      if (new Set(q.choices).size !== q.choices.length) no('two answers are the same');
      if (!q.choices.includes(q.answer)) no('the right answer must be one of the choices');
      return;
    }
    if (q.choices.length) no('a word has no choices');
    if (/\s/.test(q.answer) || [...plain(q.answer)].length < 3 || q.answer.length > 14) no('the answer must be one word of 3 to 14 letters');
    else if (new Set(plain(q.answer)).size < 2) no('the letters of this word cannot be mixed');
  });
type Question = z.output<typeof question>;
const questions = z.object({ items: z.array(question).min(1).max(200) }).strict();
const search = z.object({ game: quizGame, language: language.optional(), active: z.enum(['true', 'false']).optional(), q: z.string().trim().max(100).default(''), page });
const matches = z.object({ game: gameParam.optional(), status: z.enum(['waiting', 'playing', 'finished', 'cancelled']).optional(), user: z.string().trim().max(40).default(''), page });
const prize = z.object({ name: text(2, 60), weight: z.number().int().min(1).max(1_000_000), kind: decorKind.nullable(), itemId: z.uuid().nullable(), days: z.number().int().min(1).max(3650).nullable() }).strict()
  .refine((r) => (r.kind === null) === (r.itemId === null), 'choose an item, or none').refine((r) => r.kind || !r.days, 'days need an item');
const box = z.object({ rewards: z.array(prize).max(50), reason }).strict();
const QUESTION = `id, game_key AS game, language, difficulty, question, choices, answer, active, created_at AS "createdAt"`;
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

@ApiTags('Admin: games')
@Controller('v1/admin/games')
export class AdminGamesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Games) private readonly games: Games, @Inject(BlindBox) private readonly blindBox: BlindBox, @Inject(Live) private readonly live: Live) {}

  /** Settings and numbers of every game. Weekly room rewards are weekly events for rooms; the one that runs or comes next is `weekly`. */
  @Get() @Perm('games.manage')
  async overview() {
    const [rows, stats, bank, box, weekly, cheating] = await Promise.all([
      this.db.query('SELECT key, enabled, config, updated_at FROM games'),
      this.db.query(`SELECT game_key AS game, count(*) FILTER (WHERE status = 'playing')::int AS playing, count(*) FILTER (WHERE status = 'waiting')::int AS waiting,
        count(*) FILTER (WHERE status = 'finished' AND finished_at > now() - interval '7 days')::int AS week FROM game_sessions WHERE status IN ('waiting','playing') OR finished_at > now() - interval '7 days' GROUP BY 1`),
      this.db.query('SELECT game_key AS game, language, count(*)::int AS n FROM game_questions WHERE active GROUP BY 1, 2'),
      this.db.one(`SELECT count(*)::int AS today FROM game_rewards WHERE opened_on = (now() AT TIME ZONE 'Asia/Karachi')::date`),
      this.db.one(`SELECT id, title, starts_at AS "startsAt", ends_at AS "endsAt", jsonb_array_length(rewards) AS rewards FROM events WHERE kind = 'weekly' AND board = 'rooms' AND status = 'published' AND ends_at > now() ORDER BY starts_at LIMIT 1`),
      this.db.one(`SELECT count(*)::int AS n FROM reports WHERE kind = 'cheating' AND status <> 'closed'`),
    ]);
    const of = (key: string) => rows.find((r) => r.key === key)!;
    return {
      games: GAMES.map((game) => ({
        game, enabled: of(game).enabled as boolean, config: configOf(game, of(game).config), allModes: MODES[game].map((mode) => ({ mode, ...sizeOf(game, mode) })), updatedAt: of(game).updated_at as Date,
        playing: 0, waiting: 0, week: 0, ...stats.find((s) => s.game === game), questions: Object.fromEntries(bank.filter((b) => b.game === game).map((b) => [b.language, b.n])),
      })),
      blindBox: { enabled: of('blind_box').enabled as boolean, today: box!.today as number }, weekly: weekly ?? null, cheatingReports: cheating!.n as number,
    };
  }

  /** Games that are running keep the settings they started with. */
  @Put('settings/:game') @Perm('games.manage') @HttpCode(204)
  async configure(@Admin() a: AdminCtx, @Param('game', { schema: gameParam }) game: Game, @Body({ schema: settings }) b: z.output<typeof settings>) {
    const parsed = CONFIG_OF[game].safeParse(b.config);
    if (!parsed.success) throw bad('invalid_input', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    await this.save(a, game, b.enabled, parsed.data);
  }

  // ---- Games of chance with play points

  /** The published chances, and what people really staked and won. Nobody can choose a result. */
  @Get('play') @Perm('games.manage')
  async play() {
    const day = `date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') AT TIME ZONE 'Asia/Karachi'`;
    const [rows, used, daily] = await Promise.all([
      this.db.query('SELECT key, enabled, config FROM games'),
      this.db.query(`SELECT game_key AS game, count(DISTINCT user_id)::int AS people, -coalesce(sum(amount) FILTER (WHERE amount < 0), 0)::bigint AS staked, coalesce(sum(amount) FILTER (WHERE amount > 0), 0)::bigint AS won
        FROM play_entries WHERE created_at >= ${day} AND kind <> 'daily' GROUP BY 1`),
      this.db.one(`SELECT count(*)::int AS n FROM play_entries WHERE created_at >= ${day} AND kind = 'daily'`),
    ]);
    const of = (k: string) => rows.find((r) => r.key === k)!;
    return {
      daily: POINTS_CONFIG.parse(of('play_points').config ?? {}).daily, takenToday: daily!.n as number,
      games: PLAY_KEYS.map((game) => ({ game, enabled: of(game).enabled as boolean, config: playConfig(game, of(game).config), chances: chances(game), people: 0, staked: 0, won: 0, ...used.find((u) => u.game === game) })),
    };
  }
  @Put('play/daily') @Perm('games.manage') @HttpCode(204)
  setDaily(@Admin() a: AdminCtx, @Body({ schema: POINTS_CONFIG }) b: z.output<typeof POINTS_CONFIG>) { return this.save(a, 'play_points', true, b); }
  /** A round that already has stakes ends as it began. */
  @Put('play/:game') @Perm('games.manage') @HttpCode(204)
  async configurePlay(@Admin() a: AdminCtx, @Param('game', { schema: playParam }) game: PlayKey, @Body({ schema: settings }) b: z.output<typeof settings>) {
    const parsed = (game === 'dawat_line' ? LINE_CONFIG : ROUND_CONFIG).safeParse(b.config);
    if (!parsed.success) throw bad('invalid_input', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    await this.save(a, game, b.enabled, parsed.data);
  }
  private async save(a: AdminCtx, game: string, enabled: boolean, config: object) {
    await this.db.tx(async (tx) => {
      const before = (await tx.one('SELECT enabled, config FROM games WHERE key = $1 FOR UPDATE', [game]))!;
      await tx.query('UPDATE games SET enabled = $2, config = $3, updated_at = now() WHERE key = $1', [game, enabled, config]);
      await audit(tx, a, 'game.configured', { type: 'game', id: game }, { before, after: { enabled, config } });
    });
  }

  // ---- Questions and words

  @Get('questions') @Perm('games.manage')
  async questions(@Query({ schema: search }) s: z.output<typeof search>) {
    const where = `game_key = $1 AND ($2::text IS NULL OR language = $2) AND ($3::boolean IS NULL OR active = $3) AND ($4 = '' OR question ILIKE $5 OR answer ILIKE $5)`;
    const args = [s.game, s.language ?? null, s.active === undefined ? null : s.active === 'true', s.q, like(s.q)];
    const [items, total] = await Promise.all([
      this.db.query(`SELECT ${QUESTION} FROM game_questions WHERE ${where} ORDER BY created_at DESC, id LIMIT ${PAGE} OFFSET $6`, [...args, (s.page - 1) * PAGE]),
      this.db.one(`SELECT count(*)::int AS n FROM game_questions WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, items };
  }
  /** One or many. Questions that are already there are left out. */
  @Post('questions') @Perm('games.manage')
  addQuestions(@Admin() a: AdminCtx, @Body({ schema: questions }) b: z.output<typeof questions>) {
    return this.db.tx(async (tx) => {
      const ids: string[] = [];
      for (const q of b.items) {
        const r = await tx.one('INSERT INTO game_questions (game_key, language, difficulty, question, choices, answer, active) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id', this.values(q));
        if (r) ids.push(r.id as string);
      }
      if (ids.length) await audit(tx, a, 'game.questions_added', { type: 'game', id: b.items[0].game }, { count: ids.length, ids });
      return { added: ids.length, skipped: b.items.length - ids.length };
    });
  }
  @Put('questions/:id') @Perm('games.manage') @HttpCode(204)
  async editQuestion(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Body({ schema: question }) q: Question) {
    try {
      await this.db.tx(async (tx) => {
        const before = await tx.one(`SELECT ${QUESTION} FROM game_questions WHERE id = $1 FOR UPDATE`, [id]);
        if (!before) throw notFound('Question');
        if (before.game !== q.game) throw bad('game_fixed', 'A question cannot move to another game.');
        await tx.query('UPDATE game_questions SET game_key = $2, language = $3, difficulty = $4, question = $5, choices = $6, answer = $7, active = $8 WHERE id = $1', [id, ...this.values(q)]);
        await audit(tx, a, 'game.question_changed', { type: 'game', id: q.game }, { questionId: id, before, after: q });
      });
    } catch (e) {
      if (isDuplicate(e, 'game_questions_once')) throw conflict('question_exists', 'The same question is already there.');
      throw e;
    }
  }
  private values(q: Question) { return [q.game, q.language, q.difficulty, q.question, JSON.stringify(q.choices), q.answer, q.active]; }

  // ---- Matches

  @Get('matches') @Perm('games.manage')
  async matches(@Query({ schema: matches }) s: z.output<typeof matches>) {
    const where = `($1::text IS NULL OR s.game_key = $1) AND ($2::text IS NULL OR s.status = $2) AND ($3 = '' OR EXISTS (SELECT 1 FROM game_players g JOIN users u ON u.id = g.user_id WHERE g.session_id = s.id AND (u.public_id::text = $3 OR u.username = $3 OR u.id::text = $3)))`;
    const args = [s.game ?? null, s.status ?? null, s.user.toLowerCase().replace(/^@/, '')];
    const [items, total] = await Promise.all([
      this.db.query(
        `SELECT s.id, s.game_key AS game, s.mode, s.status, s.created_at AS "createdAt", s.finished_at AS "finishedAt", s.voided_at IS NOT NULL AS voided, r.title AS room,
           (SELECT json_agg(json_build_object('id', g.user_id, 'name', p.display_name, 'place', g.place, 'points', g.points) ORDER BY g.place NULLS LAST, g.seat) FROM game_players g JOIN profiles p ON p.user_id = g.user_id WHERE g.session_id = s.id) AS players
         FROM game_sessions s LEFT JOIN rooms r ON r.id = s.room_id WHERE ${where} ORDER BY s.created_at DESC, s.id LIMIT ${PAGE} OFFSET $4`, [...args, (s.page - 1) * PAGE]),
      this.db.one(`SELECT count(*)::int AS n FROM game_sessions s WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, items };
  }
  /** Every move with its time, so that a complaint about cheating can be checked. */
  @Get('matches/:id') @Perm('games.manage')
  async match(@Param('id', uuid) id: string) {
    const m = await this.db.one(
      `SELECT s.id, s.game_key AS game, s.mode, s.language, s.status, s.created_at AS "createdAt", s.started_at AS "startedAt", s.finished_at AS "finishedAt", s.voided_at AS "voidedAt", s.void_reason AS "voidReason", a.name AS "voidedBy",
         r.id AS "roomId", r.title AS room, s.state->'core'->'questions' AS questions
       FROM game_sessions s LEFT JOIN rooms r ON r.id = s.room_id LEFT JOIN admin_accounts a ON a.id = s.voided_by WHERE s.id = $1`, [id]);
    if (!m) throw notFound('Match');
    const [players, moves, reports] = await Promise.all([
      this.db.query(
        `SELECT u.id, u.public_id AS "publicId", p.display_name AS name, g.seat, g.score, g.place, g.points, g.left_at AS "leftAt",
           (SELECT count(*)::int FROM game_moves v WHERE v.session_id = g.session_id AND v.user_id = u.id AND NOT v.automatic AND v.move->>'t' <> 'left') AS moves,
           (SELECT count(*)::int FROM game_moves v WHERE v.session_id = g.session_id AND v.user_id = u.id AND v.automatic) AS automatic
         FROM game_players g JOIN users u ON u.id = g.user_id JOIN profiles p ON p.user_id = u.id WHERE g.session_id = $1 ORDER BY g.seat`, [id]),
      this.db.query('SELECT id, user_id AS "userId", automatic, move, at FROM game_moves WHERE session_id = $1 ORDER BY id LIMIT 3000', [id]),
      this.db.query('SELECT id, number, status FROM reports WHERE target_game_id = $1 ORDER BY number', [id]),
    ]);
    const { questions, ...match } = m;
    return { ...match, questions: ((questions ?? []) as Row[]).map((q) => ({ text: q.text, answer: q.answer })), players, moves, reports };
  }
  /** The match counts for no ranking and no tournament that is still running. It cannot be undone. */
  @Post('matches/:id/void') @Perm('games.manage') @HttpCode(204)
  async void(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Body({ schema: why }) b: z.output<typeof why>) {
    await this.db.tx(async (tx) => {
      const m = await tx.one('SELECT status, voided_at FROM game_sessions WHERE id = $1 FOR UPDATE', [id]);
      if (!m) throw notFound('Match');
      if (m.status !== 'finished') throw conflict('match_not_finished', 'Only a finished match can be voided.');
      if (m.voided_at) throw conflict('already_voided', 'This match was already voided.');
      await tx.query('UPDATE game_sessions SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1', [id, a.id, b.reason]);
      await audit(tx, a, 'game.match_voided', { type: 'match', id }, {}, b.reason);
    });
  }
  @Post('matches/:id/stop') @Perm('games.manage') @HttpCode(204)
  async stop(@Admin() a: AdminCtx, @Param('id', uuid) id: string, @Body({ schema: why }) b: z.output<typeof why>) {
    const out = await this.db.tx(async (tx) => {
      const r = await this.games.stop(tx, id);
      await audit(tx, a, 'game.match_stopped', { type: 'match', id }, { from: r.status }, b.reason);
      return r.out;
    });
    await this.live.publish(out);
  }

  // ---- Lucky Blind Box

  /** The published chances, and how often each result really came out. */
  @Get('blind-box') @Perm('games.manage')
  async box() {
    const [g, list, seen, last, ...items] = await Promise.all([
      this.db.one(`SELECT enabled FROM games WHERE key = 'blind_box'`), this.blindBox.list(),
      this.db.query(`SELECT blind_box_reward_id AS id, count(*)::int AS n FROM game_rewards WHERE blind_box_reward_id IS NOT NULL GROUP BY 1`),
      this.db.query(`SELECT g.id, g.created_at AS "createdAt", u.id AS "userId", u.public_id AS "publicId", p.display_name AS "displayName", r.name, g.detail, g.inventory_id AS "inventoryId"
        FROM game_rewards g JOIN blind_box_rewards r ON r.id = g.blind_box_reward_id JOIN users u ON u.id = g.user_id JOIN profiles p ON p.user_id = u.id ORDER BY g.created_at DESC LIMIT 50`),
      ...decorKind.options.map((k) => this.db.query(`SELECT id, name FROM ${DECOR[k].table} WHERE eligibility = 'event' AND active ORDER BY name, id`)),
    ]);
    return {
      enabled: g!.enabled as boolean, total: list.total, rewards: list.rewards.map((r: Row) => ({ ...r, given: (seen.find((s) => s.id === r.id)?.n ?? 0) as number })), last,
      items: decorKind.options.flatMap((kind, i) => items[i].map((d) => ({ kind, id: d.id as string, name: d.name as string }))),
    };
  }
  /** Replaces the whole list. The app shows the new chances at once. */
  @Put('blind-box') @Perm('games.manage') @HttpCode(204)
  async setBox(@Admin() a: AdminCtx, @Body({ schema: box }) b: z.output<typeof box>) {
    await this.db.tx(async (tx) => {
      const g = (await tx.one(`SELECT enabled FROM games WHERE key = 'blind_box' FOR UPDATE`))!;
      if (g.enabled) this.enough(b.rewards);
      for (const r of b.rewards) if (r.kind && !await tx.one(`SELECT 1 FROM ${DECOR[r.kind].table} WHERE id = $1 AND active AND eligibility = 'event'`, [r.itemId])) throw bad('not_an_event_item', 'A reward must be an active frame, entrance or badge marked as an event item.');
      const before = await this.current(tx);
      await tx.query('UPDATE blind_box_rewards SET active = false WHERE active');
      for (const r of b.rewards) await tx.query(`INSERT INTO blind_box_rewards (name, weight, days${r.kind ? `, ${DECOR[r.kind].column}` : ''}) VALUES ($1,$2,$3${r.kind ? ',$4' : ''})`, [r.name, r.weight, r.days, ...(r.kind ? [r.itemId] : [])]);
      await audit(tx, a, 'game.blind_box_changed', { type: 'game', id: 'blind_box' }, { before, after: b.rewards }, b.reason);
    });
  }
  @Put('blind-box/open') @Perm('games.manage') @HttpCode(204)
  async openBox(@Admin() a: AdminCtx, @Body({ schema: z.object({ enabled: z.boolean() }).strict() }) b: { enabled: boolean }) {
    await this.db.tx(async (tx) => {
      const g = (await tx.one(`SELECT enabled FROM games WHERE key = 'blind_box' FOR UPDATE`))!;
      if (b.enabled) this.enough(await this.current(tx));
      await tx.query(`UPDATE games SET enabled = $1, updated_at = now() WHERE key = 'blind_box'`, [b.enabled]);
      await audit(tx, a, 'game.configured', { type: 'game', id: 'blind_box' }, { before: g.enabled, after: b.enabled });
    });
  }
  private current(sql: Sql) { return sql.query(`SELECT ${RESULT} FROM blind_box_rewards r WHERE r.active ORDER BY r.weight, r.name`); }
  private enough(list: { kind?: string | null }[]) { if (!list.some((r) => r.kind)) throw conflict('box_empty', 'Add at least one item to the box first.'); }
}
