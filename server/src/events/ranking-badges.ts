import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { BLOCKED } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { Db, type Sql } from '../common/db.js';
import { notify } from '../notifications/notify.js';
import type { Period } from '../social/family-ranking.js';
import { BOARDS, boardSql, type Board } from './boards.js';

const EVERY_MS = 60_000;
type Length = 'day' | 'week' | 'month';
/** How long the badge of a finished day, week or month is worn. */
const DAYS: Record<Length, number> = { day: 1, week: 7, month: 30 };
const LENGTH: Record<Period, Length> = { today: 'day', yesterday: 'day', week: 'week', last_week: 'week', month: 'month', last_month: 'month' };
const SINCE = `(SELECT (value #>> '{}')::timestamptz FROM app_settings WHERE key = 'ranking_badges_since')`;
/** The daily lucky ranking already has its own daily event with the Lucky Champion badge. */
const gives = (b: Board, l: Length) => b !== 'lucky' || l !== 'day';
const WORDS: Record<Board, [string, string]> = {
  givers: ['Top Rich', 'ٹاپ رچ'], receivers: ['Top Charm', 'ٹاپ چارم'], rooms: ['Top Rooms', 'ٹاپ رومز'], hosts: ['Top Hosts', 'ٹاپ ہوسٹس'], families: ['Top Family', 'ٹاپ فیملی'], agencies: ['Top Agency', 'ٹاپ ایجنسی'],
  players: ['Top Players', 'ٹاپ پلیئرز'], lucky: ['Top Lucky', 'ٹاپ لکی'], golden_glory: ['Golden Glory', 'گولڈن گلوری'],
};
const WHEN: Record<Length, [string, string]> = { day: ['daily', 'روزانہ'], week: ['weekly', 'ہفتہ وار'], month: ['monthly', 'ماہانہ'] };

/** Rankings give fame and badges, never coins. The first three of each finished day, week and month wear a badge for as long again. */
@Injectable()
export class RankingBadges implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(@Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config) {}
  onModuleInit() {
    if (this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => { this.running ??= this.awardDue().catch((e: Error) => console.error('ranking badges', e.message)).finally(() => { this.running = undefined; }); }, EVERY_MS);
    this.timer.unref();
  }
  async onModuleDestroy() { clearInterval(this.timer); await this.running; }

  /** What the first three of a board will wear, or null when this board gives no badge for that time. */
  async shown(b: Board, p: Period) {
    const length = LENGTH[p];
    if (!gives(b, length)) return null;
    const items = await this.db.query(`SELECT r.place, d.name, d.asset_url AS "assetUrl" FROM ranking_badges r JOIN badges d ON d.id = r.badge_id WHERE r.board = $1 AND ${SINCE} IS NOT NULL ORDER BY r.place`, [b]);
    return items.length ? { days: DAYS[length], items } : null;
  }

  /** Periods that ended a minute ago or earlier and have no result yet: up to three days back, and the last week and month. */
  async awardDue() {
    const due = await this.db.query(
      `WITH p AS (SELECT 'day' AS length, n FROM generate_series(1, 3) n UNION ALL VALUES ('week', 1), ('month', 1)),
         t AS (SELECT length, date_trunc(length, now() AT TIME ZONE 'Asia/Karachi') AS now, ('1 ' || length)::interval AS step, n FROM p),
         r AS (SELECT length, (now - n * step) AT TIME ZONE 'Asia/Karachi' AS "from", (now - (n - 1) * step) AT TIME ZONE 'Asia/Karachi' AS "until" FROM t)
       SELECT b.board, r.* FROM r, unnest($1::text[]) AS b(board)
       WHERE r.until <= now() - interval '1 minute' AND r.until > ${SINCE} AND NOT EXISTS (SELECT 1 FROM ranking_results x WHERE x.board = b.board AND x.period = r.length AND x.from_at = r.from) ORDER BY r.until, b.board`, [BOARDS]);
    for (const d of due) {
      if (gives(d.board, d.length)) await this.award(d.board, d.length, d.from, d.until).catch((e: Error) => console.error('ranking not rewarded', d.board, d.length, e.message));
    }
  }

  /** The result, the badges and the messages are saved together, and once, also with several servers. */
  private award(board: Board, length: Length, from: Date, until: Date) {
    return this.db.tx(async (tx) => {
      const result = await tx.one('INSERT INTO ranking_results (board, period, from_at, until_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [board, length, from, until]);
      if (!result) return;
      const q = boardSql(board, { from, until }, true);
      // In the order of the people, so that two rankings rewarded together cannot wait for each other.
      const winners = await tx.query(
        `${q.sql} SELECT b.id AS subject, b.score, b.place, u.id AS "user", r.badge_id AS badge, d.name FROM board b JOIN users u ON u.id = b.winner JOIN ranking_badges r ON r.board = $4 AND r.place = b.place JOIN badges d ON d.id = r.badge_id
         WHERE b.score > 0 AND NOT ${BLOCKED} ORDER BY u.id, b.place`, [...q.args, board]);
      for (const w of winners) {
        const item = await giveItem(tx, w.user, 'badge_id', w.badge, DAYS[length], `ranking:${result.id}`, true);
        await tx.query('INSERT INTO ranking_awards (result_id, place, subject_id, score, user_id, inventory_id) VALUES ($1,$2,$3,$4,$5,$6)', [result.id, w.place, w.subject, w.score, w.user, item]);
        await notify(tx, w.user, 'event', {
          en: { title: WORDS[board][0], body: `Number ${w.place} of the ${WHEN[length][0]} ranking! You wear the badge ${w.name} for ${DAYS[length] === 1 ? 'a day' : `${DAYS[length]} days`}.` },
          ur: { title: WORDS[board][1], body: `${WHEN[length][1]} رینکنگ میں نمبر ${w.place}! بیج ${w.name} ${DAYS[length]} دن کے لیے آپ کا ہے۔` },
        }, { ranking: board, period: { day: 'yesterday', week: 'last_week', month: 'last_month' }[length] });
      }
    });
  }
}

/** Puts a reward in somebody's bag. A timed item that the person already has continues after its present end. column is one of DECOR. */
export async function giveItem(tx: Sql, userId: string, column: string, itemId: string, days: number | null, reference: string, worn = false) {
  await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('bag:' || $1::text, 0))`, [userId]);
  return (await tx.one(
    `INSERT INTO inventory (user_id, ${column}, source, source_reference, expires_at, equipped)
     SELECT $1, $2, 'event', $3, greatest(now(), (SELECT max(expires_at) FROM inventory WHERE user_id = $1 AND ${column} = $2 AND revoked_at IS NULL)) + make_interval(days => $4::int), $5 RETURNING id`,
    [userId, itemId, reference, days, worn]))!.id as string;
}
