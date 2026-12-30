import type { Row, Sql } from '../common/db.js';
import { start } from './family-ranking.js';

/** The days on which a task began, in Pakistan. */
const STARTS = { day: `(now() AT TIME ZONE 'Asia/Karachi')::date`, week: `date_trunc('week', now() AT TIME ZONE 'Asia/Karachi')::date` } as const;
const TODAY = STARTS.day;
/** Tasks that count the same thing over a day and over a week share a rule. f is the family, s and e the beginning and end. */
const FROM = { day: start('day'), week: start('week') } as const;
type Per = keyof typeof FROM;

/** SQL: minutes members were on a microphone in any room while in the family, also those speaking now. */
const MIC = (s: string) => `(SELECT coalesce(floor(sum(extract(epoch FROM least(x.ended, m.until_at) - greatest(x.started, m.from_at, ${s}))) / 60), 0)::int
  FROM (SELECT user_id, started_at AS started, ended_at AS ended FROM mic_sessions WHERE ended_at > ${s} UNION ALL SELECT user_id, taken_at, now() FROM microphone_seats WHERE user_id IS NOT NULL) x
  JOIN family_stints m ON m.user_id = x.user_id AND m.family_id = $1 WHERE least(x.ended, m.until_at) > greatest(x.started, m.from_at, ${s}))`;
/** SQL: how far a family ($1) is. Everything counts only while the person was in the family. */
const DONE: Record<string, { per: Per; sql: (s: string) => string }> = {
  checkin: { per: 'day', sql: () => `(SELECT count(*)::int FROM family_checkins WHERE family_id = $1 AND day = ${TODAY})` },
  checkin_week: { per: 'week', sql: () => `(SELECT count(*)::int FROM family_checkins WHERE family_id = $1 AND day >= ${STARTS.week})` },
  // People, not messages, so that nobody gains by filling the chat.
  chat: { per: 'day', sql: (s) => `(SELECT count(DISTINCT sender_id)::int FROM messages WHERE family_id = $1 AND deleted_at IS NULL AND created_at >= ${s})` },
  room: {
    per: 'day', sql: (s) => `(SELECT count(DISTINCT v.user_id)::int FROM room_visits v JOIN rooms r ON r.id = v.room_id AND r.family_id = $1
      JOIN family_stints m ON m.user_id = v.user_id AND m.family_id = $1 AND v.joined_at < m.until_at AND coalesce(v.left_at, now()) > m.from_at WHERE coalesce(v.left_at, now()) >= ${s})`,
  },
  mic: { per: 'day', sql: MIC }, mic_week: { per: 'week', sql: MIC },
  gifts_week: { per: 'week', sql: (s) => `(SELECT coalesce(sum(g.quantity), 0)::int FROM gift_transactions g JOIN family_stints m ON m.user_id = g.sender_id AND m.family_id = $1 AND g.created_at >= m.from_at AND g.created_at < m.until_at WHERE g.status = 'completed' AND g.created_at >= ${s})` },
};
export const TASKS = Object.keys(DONE) as [string, ...string[]];

export interface Task { key: string; per: Per; goal: number; points: number; done: number; collected: boolean; endsAt: Date }
/** The tasks that are on, with how far the family is now. */
export async function tasksOf(sql: Sql, familyId: string, only?: string): Promise<Task[]> {
  const progress = Object.entries(DONE).map(([k, d]) => `WHEN '${k}' THEN ${d.sql(FROM[d.per])}`).join('\n');
  return await sql.query(
    `SELECT t.key, t.per, t.goal, t.points, CASE t.key ${progress} ELSE 0 END AS done,
       EXISTS (SELECT 1 FROM family_task_rewards w WHERE w.family_id = $1 AND w.task_key = t.key AND w.starts_on = CASE t.per WHEN 'day' THEN ${STARTS.day} ELSE ${STARTS.week} END) AS collected,
       CASE t.per WHEN 'day' THEN ${start('day', ` + interval '1 day'`)} ELSE ${start('week', ` + interval '1 week'`)} END AS "endsAt"
     FROM family_tasks t WHERE t.enabled AND ($2::text IS NULL OR t.key = $2) ORDER BY t.sort_order`, [familyId, only ?? null]) as unknown as Task[];
}
export const checkedIn = async (sql: Sql, userId: string) => !!(await sql.one(`SELECT 1 FROM family_checkins WHERE user_id = $1 AND day = ${TODAY}`, [userId]));
/** False when the person already signed in today, for any family. */
export const checkIn = async (sql: Sql, familyId: string, userId: string) =>
  !!(await sql.one(`INSERT INTO family_checkins (user_id, day, family_id) VALUES ($1, ${TODAY}, $2) ON CONFLICT DO NOTHING RETURNING 1`, [userId, familyId]));

/** Adds the points of one finished task. Null when they were collected before. The family must be locked. */
export async function reward(sql: Sql, familyId: string, userId: string, task: Task): Promise<Row | null> {
  const saved = await sql.one(`INSERT INTO family_task_rewards (family_id, task_key, starts_on, points, collected_by) VALUES ($1,$2,${STARTS[task.per]},$3,$4) ON CONFLICT DO NOTHING RETURNING 1`, [familyId, task.key, task.points, userId]);
  if (!saved) return null;
  return (await sql.one(`UPDATE families SET points = points + $2 WHERE id = $1 RETURNING points, family_level(points) AS level, family_level(points - $2) AS before`, [familyId, task.points]))!;
}

/** SQL: how many people the family f may hold: the general limit, and more for every level. */
export const PLACES = `((SELECT (value #>> '{}')::int FROM app_settings WHERE key = 'family_max_members') + (family_level(f.points) - 1) * (SELECT (value #>> '{}')::int FROM app_settings WHERE key = 'family_places_per_level'))`;
const LAST = 30;
/** Where a level begins, and the next one; null at the last level. */
export const steps = (level: number) => ({ levelAt: 50 * level * (level - 1), nextAt: level >= LAST ? null : 50 * level * (level + 1) });
