import { z } from 'zod';
import type { Sql } from '../common/db.js';
import { PERSON } from '../rooms/snapshot.js';

/** SQL columns of a family. Needs families f, and the owner as u and p. */
export const FAMILY = `f.id, f.public_id AS "publicId", f.name, f.tag, f.notice, f.logo_url AS "logoUrl", family_level(f.points) AS level, f.join_mode AS "joinMode", f.status, f.created_at AS "createdAt", ${PERSON} AS owner,
  (SELECT count(*)::int FROM family_members m WHERE m.family_id = f.id) AS members`;
export const FAMILY_FROM = 'families f JOIN users u ON u.id = f.owner_id JOIN profiles p ON p.user_id = u.id';

/** Days start at midnight, weeks on Monday and months on the 1st, all in Pakistan. */
export const PERIODS = ['today', 'yesterday', 'week', 'last_week', 'month', 'last_month'] as const;
export type Period = (typeof PERIODS)[number];
export const period = z.object({ period: z.enum(PERIODS).default('week') });

/** SQL: when the present day, week or month began. */
export const start = (unit: string, back = '') => `((date_trunc('${unit}', now() AT TIME ZONE 'Asia/Karachi')${back}) AT TIME ZONE 'Asia/Karachi')`;
export const RANGE: Record<Period, [string, string]> = {
  today: [start('day'), start('day', ` + interval '1 day'`)], yesterday: [start('day', ` - interval '1 day'`), start('day')],
  week: [start('week'), start('week', ` + interval '1 week'`)], last_week: [start('week', ` - interval '1 week'`), start('week')], month: [start('month'), start('month', ` + interval '1 month'`)], last_month: [start('month', ` - interval '1 month'`), start('month')],
};
/** Families in order of the coins their members spent on gifts while in the family. Suspended and closed families are left out. */
const board = (p: Period) => `WITH scores AS (
    SELECT s.family_id, sum(g.total_coins)::bigint AS coins, count(DISTINCT g.sender_id)::int AS givers
    FROM gift_transactions g JOIN family_stints s ON s.user_id = g.sender_id AND g.created_at >= s.from_at AND g.created_at < s.until_at
    WHERE g.status = 'completed' AND g.created_at >= ${RANGE[p][0]} AND g.created_at < ${RANGE[p][1]} GROUP BY s.family_id
  ), board AS (SELECT x.*, rank() OVER (ORDER BY x.coins DESC)::int AS rank FROM scores x JOIN families f ON f.id = x.family_id WHERE f.status = 'active')`;

export async function ranking(sql: Sql, p: Period, limit: number) {
  const [families, dates] = await Promise.all([
    sql.query(`${board(p)} SELECT b.rank, b.coins, b.givers, ${FAMILY} FROM board b JOIN ${FAMILY_FROM} ON f.id = b.family_id ORDER BY b.rank, f.created_at, f.id LIMIT $1`, [limit]),
    sql.one(`SELECT ${RANGE[p][0]} AS "from", ${RANGE[p][1]} AS "until"`),
  ]);
  return { period: p, from: dates!.from as Date, until: dates!.until as Date, families };
}
/** One family's place, or null while it has none. */
export async function placeOf(sql: Sql, familyId: string, p: Period) {
  return (await sql.one(`${board(p)} SELECT rank, coins FROM board WHERE family_id = $1`, [familyId])) ?? null;
}
