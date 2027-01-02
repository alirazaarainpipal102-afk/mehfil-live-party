import { BLOCKED } from '../common/access.js';
import type { Sql } from '../common/db.js';
import { FRAME, LEVEL } from '../membership/levels.js';

export const BOARDS = ['givers', 'receivers', 'rooms', 'hosts', 'families', 'agencies', 'players', 'lucky', 'golden_glory'] as const;
export type Board = (typeof BOARDS)[number];

const PERSON_ROW = `u.id, p.display_name AS name, u.public_id::text AS code, p.photo_url AS "photoUrl", NULL::int AS members, ${LEVEL('vip', 'u.id')} AS vip, ${LEVEL('svip', 'u.id')} AS svip, ${FRAME('u.id')} AS "frameUrl"`;
const PEOPLE = 'users u JOIN profiles p ON p.user_id = u.id';
/**
 * Where each board finds its gifts (g), who is listed, and who receives a reward for it. Values are fixed here and safe to place in SQL.
 * A gift counts for the family or agency its sender or host was in at that moment, and for a host from their approval on.
 */
const DEF: Record<Board, { key: string; join: string; from: string; id: string; listed: string; row: string; winner: string; mine: string }> = {
  givers: { key: 'g.sender_id', join: '', from: PEOPLE, id: 'u.id', listed: `NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: 'SELECT $1::uuid AS id' },
  receivers: { key: 'g.receiver_id', join: '', from: PEOPLE, id: 'u.id', listed: `NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: 'SELECT $1::uuid AS id' },
  hosts: {
    key: 'g.receiver_id', join: 'JOIN hosts h ON h.user_id = g.receiver_id AND g.created_at >= h.approved_at', from: `${PEOPLE} JOIN hosts h ON h.user_id = u.id`, id: 'u.id',
    listed: `h.status = 'approved' AND NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: `SELECT user_id AS id FROM hosts WHERE user_id = $1 AND status = 'approved'`,
  },
  // Points from finished games; the only board that does not count gifts.
  players: { key: 'g.user_id', join: '', from: PEOPLE, id: 'u.id', listed: `NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: 'SELECT $1::uuid AS id' },
  // Lucky points from lucky gifts, not coins.
  lucky: { key: 'g.user_id', join: '', from: PEOPLE, id: 'u.id', listed: `NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: 'SELECT $1::uuid AS id' },
  golden_glory: { key: 'g.sender_id', join: 'JOIN gifts gg ON gg.id = g.gift_id AND gg.golden_glory_position IS NOT NULL', from: PEOPLE, id: 'u.id', listed: `NOT ${BLOCKED}`, row: PERSON_ROW, winner: 'u.id', mine: 'SELECT $1::uuid AS id' },
  // Invite-only rooms are not shown to outsiders anywhere.
  rooms: {
    key: 'g.room_id', join: '', from: 'rooms r', id: 'r.id', listed: `r.status <> 'closed' AND r.visibility <> 'invite'`,
    row: `r.id, r.title AS name, r.public_id::text AS code, r.cover_url AS "photoUrl", NULL::int AS members`, winner: 'r.owner_id', mine: `SELECT id FROM rooms WHERE owner_id = $1 AND status <> 'closed' AND visibility <> 'invite'`,
  },
  families: {
    key: 's.family_id', join: 'JOIN family_stints s ON s.user_id = g.sender_id AND g.created_at >= s.from_at AND g.created_at < s.until_at', from: 'families f', id: 'f.id', listed: `f.status = 'active'`,
    row: `f.id, f.name::text AS name, f.tag AS code, f.logo_url AS "photoUrl", (SELECT count(*)::int FROM family_members m WHERE m.family_id = f.id) AS members`, winner: 'f.owner_id', mine: 'SELECT family_id AS id FROM family_members WHERE user_id = $1',
  },
  agencies: {
    key: 'm.agency_id',
    join: `JOIN hosts h ON h.user_id = g.receiver_id AND g.created_at >= h.approved_at
      JOIN agency_membership_history m ON m.user_id = g.receiver_id AND m.role = 'host' AND g.created_at >= m.joined_at AND (m.left_at IS NULL OR g.created_at < m.left_at)`,
    from: 'agencies a', id: 'a.id', listed: `a.status = 'approved'`,
    row: `a.id, a.name::text AS name, a.code, '' AS "photoUrl", (SELECT count(*)::int FROM agency_members m WHERE m.agency_id = a.id AND m.role = 'host') AS members`, winner: 'a.owner_id', mine: 'SELECT agency_id AS id FROM agency_members WHERE user_id = $1',
  },
};
/** Boards of people, where a rule about the age of an account makes sense. */
export const PERSONAL: Board[] = ['givers', 'receivers', 'hosts', 'players', 'lucky', 'golden_glory'];
export const rowOf = (b: Board) => ({ row: DEF[b].row, from: DEF[b].from, id: DEF[b].id });

export interface Span { from: Date; until: Date; /** Only gifts of these categories, or for players only these games. */ only?: string[]; /** Accounts must have been this old at the start. */ minAccountDays?: number }

const GIFTS = (d: { key: string; join: string }) => `SELECT ${d.key} AS id, sum(g.total_coins)::bigint AS score, max(g.created_at) AS last_at FROM gift_transactions g ${d.join}
        WHERE g.status = 'completed' AND g.created_at >= $1 AND g.created_at < $2 AND ${d.key} IS NOT NULL
          AND (cardinality($3::text[]) = 0 OR EXISTS (SELECT 1 FROM gifts c WHERE c.id = g.gift_id AND c.category = ANY($3))) GROUP BY 1`;
const POINTS = `SELECT g.user_id AS id, sum(g.points)::bigint AS score, max(s.finished_at) AS last_at FROM game_sessions s JOIN game_players g ON g.session_id = s.id AND g.points > 0
        WHERE s.status = 'finished' AND s.voided_at IS NULL AND s.finished_at >= $1 AND s.finished_at < $2 AND (cardinality($3::text[]) = 0 OR s.game_key = ANY($3)) GROUP BY 1`;

const LUCKY = `SELECT g.sender_id AS id, sum(d.points)::bigint AS score, max(g.created_at) AS last_at FROM gift_transactions g JOIN lucky_draws d ON d.gift_transaction_id = g.id
        WHERE g.status = 'completed' AND g.created_at >= $1 AND g.created_at < $2 AND (cardinality($3::text[]) = 0 OR 'lucky' = ANY($3)) GROUP BY 1`;

/** WITH board AS (id, score, winner, place). Coins of the gifts or points of the games, best first. unique: whoever reached an equal score first is ahead; otherwise they share the place. */
export function boardSql(b: Board, s: Span, unique = false): { sql: string; args: unknown[] } {
  const d = DEF[b], days = PERSONAL.includes(b) ? s.minAccountDays ?? 0 : 0;
  return {
    sql: `WITH scores AS (
        ${b === 'players' ? POINTS : b === 'lucky' ? LUCKY : GIFTS(d)}
      ), board AS (
        SELECT x.id, x.score, ${d.winner} AS winner, ${unique ? 'row_number() OVER (ORDER BY x.score DESC, x.last_at, x.id)' : 'rank() OVER (ORDER BY x.score DESC)'}::int AS place
        FROM scores x JOIN ${d.from} ON ${d.id} = x.id WHERE ${d.listed} AND ${days ? `u.created_at <= $1::timestamptz - make_interval(days => ${Math.trunc(days)})` : 'true'})`,
    args: [s.from, s.until, s.only ?? []],
  };
}

export interface Line { place: number; score: number; id: string; name: string; code: string; photoUrl: string; members: number | null }
export async function top(sql: Sql, b: Board, s: Span, limit: number, unique = false): Promise<Line[]> {
  const q = boardSql(b, s, unique), d = DEF[b];
  return await sql.query(`${q.sql} SELECT b.place, b.score, ${d.row} FROM board b JOIN ${d.from} ON ${d.id} = b.id ORDER BY b.place, ${d.id} LIMIT $4`, [...q.args, limit]) as unknown as Line[];
}
/** What a person has on a board: themselves, or their room, family or agency. */
export const mineOn = async (sql: Sql, b: Board, me: string) => (await sql.query(DEF[b].mine, [me])).map((r) => r.id as string);
export interface Mine { id: string; place: number | null; score: number }
/** My own place, also when it is below the shown list. Null when I have nothing that could be listed. */
export async function myPlace(sql: Sql, b: Board, s: Span, me: string, unique = false): Promise<Mine | null> {
  const ids = await mineOn(sql, b, me);
  if (!ids.length) return null;
  const q = boardSql(b, s, unique);
  return (await sql.one(`${q.sql} SELECT id, place, score FROM board WHERE id = ANY($4) ORDER BY place LIMIT 1`, [...q.args, ids]) as Mine | undefined) ?? { id: ids[0], place: null, score: 0 };
}
