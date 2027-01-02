import type { Sql } from '../common/db.js';
import { FRAME, HAS, LEVEL, WEAR } from '../membership/levels.js';

/** SQL: what everyone may see about a person. Needs users u and profiles p. */
export const PERSON = `json_build_object('id', u.id, 'publicId', u.public_id, 'name', p.display_name, 'photoUrl', p.photo_url, 'level', p.level,
  'vip', ${LEVEL('vip', 'u.id')}, 'svip', ${LEVEL('svip', 'u.id')}, 'goldName', ${HAS('u.id', 'goldName')}, 'frameUrl', ${FRAME('u.id')}, 'wear', ${WEAR('u.id')})`;
/** SQL: people in the room now. Needs rooms r. */
export const ONLINE = `(SELECT count(*)::int FROM room_visits v WHERE v.room_id = r.id AND v.left_at IS NULL)`;
/** SQL columns of a room for lists. Needs rooms r, and the owner as u and p. */
export const ROOM = `r.id, r.public_id AS "publicId", r.title, r.category, r.visibility, r.cover_url AS "coverUrl", coalesce((SELECT d.asset_url FROM inventory i JOIN decorations d ON d.id = i.decoration_id WHERE i.user_id = r.owner_id AND i.decoration_kind = 'background' AND i.equipped AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now()) AND d.asset_url <> ''), r.background_url) AS "backgroundUrl", r.announcement,
  r.seat_count AS "seatCount", r.seat_permission AS "seatPermission", r.status, r.live_since AS "liveSince", ${PERSON} AS owner, ${ONLINE} AS online`;
/** SQL: today in Pakistan. */
const TODAY = `(now() AT TIME ZONE 'Asia/Karachi')::date`;
/** SQL: coins of all gifts ever sent in a room. */
export const ROOM_COINS = (room: string) => `coalesce((SELECT coins FROM room_gift_totals WHERE room_id = ${room}), 0)`;
/** SQL: coins of the gifts a person received today in a room. */
export const COINS_TODAY = (room: string, user: string) => `coalesce((SELECT received FROM room_gift_days WHERE room_id = ${room} AND day = ${TODAY} AND user_id = ${user}), 0)`;
export const ROOM_FROM = 'rooms r JOIN users u ON u.id = r.owner_id JOIN profiles p ON p.user_id = r.owner_id';

const PERSON_BY = (id: string) => `(SELECT ${PERSON} FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ${id})`;

/** The whole visible state of a room. Phones replace what they have with this, so a missed update repairs itself. */
export const roomState = (db: Sql, roomId: string) => db.one(
  `SELECT ${ROOM}, ${ROOM_COINS('r.id')} AS "giftCoins",
     ARRAY(SELECT user_id FROM room_members m WHERE m.room_id = r.id AND m.role = 'moderator') AS moderators,
     (SELECT coalesce(json_agg(json_build_object('position', s.position, 'locked', s.locked, 'muted', s.muted, 'mutedByModerator', s.muted_by_moderator,
        'giftCoins', ${COINS_TODAY('r.id', 's.user_id')}, 'user', ${PERSON_BY('s.user_id')}) ORDER BY s.position), '[]')
        FROM microphone_seats s WHERE s.room_id = r.id) AS seats,
     (SELECT coalesce(json_agg(json_build_object('kind', q.kind, 'user', ${PERSON_BY('q.user_id')}) ORDER BY q.created_at), '[]') FROM mic_requests q WHERE q.room_id = r.id) AS "micRequests"
   FROM ${ROOM_FROM} WHERE r.id = $1`, [roomId]);

/** What a room's gifts are worth in coins: all time, today, and today's twenty first senders and receivers. */
export const roomGifts = async (db: Sql, roomId: string) => {
  const top = (what: 'sent' | 'received') => db.query(
    `SELECT ${PERSON} AS person, d.${what} AS coins FROM room_gift_days d JOIN users u ON u.id = d.user_id JOIN profiles p ON p.user_id = u.id
     WHERE d.room_id = $1 AND d.day = ${TODAY} AND d.${what} > 0 ORDER BY d.${what} DESC, u.id LIMIT 20`, [roomId]);
  const [sum, senders, receivers] = await Promise.all([
    db.one(`SELECT ${ROOM_COINS('$1::uuid')} AS total, (SELECT coalesce(sum(sent), 0)::bigint FROM room_gift_days WHERE room_id = $1 AND day = ${TODAY}) AS today`, [roomId]), top('sent'), top('received')]);
  return { total: sum!.total as number, today: sum!.today as number, senders, receivers };
};

export const MESSAGE = `m.id, m.kind, m.body, m.created_at AS "createdAt", ${PERSON} AS sender`;
export const recentMessages = async (db: Sql, roomId: string, before?: number, limit = 50) => (await db.query(
  `SELECT ${MESSAGE} FROM messages m JOIN users u ON u.id = m.sender_id JOIN profiles p ON p.user_id = u.id
   WHERE m.room_id = $1 AND m.deleted_at IS NULL AND ($2::bigint IS NULL OR m.id < $2) ORDER BY m.id DESC LIMIT $3`, [roomId, before ?? null, limit])).reverse();
