import type { Sql } from '../common/db.js';

/** SQL: whether person $n is in the family of room r. */
export const IN_FAMILY = (user: string) => `EXISTS (SELECT 1 FROM family_members fm WHERE fm.family_id = r.family_id AND fm.user_id = ${user})`;
const ROOM = `(SELECT id FROM rooms WHERE family_id = $1 AND status <> 'closed')`;

/** The owner and elders of a family look after its room; everybody else is an ordinary visitor. A new elder's ban there ends. */
export async function familyRoomRole(tx: Sql, familyId: string, userId: string, role: 'moderator' | 'member') {
  if (role === 'member') await tx.query(`UPDATE room_members SET role = 'member' WHERE room_id = ${ROOM} AND user_id = $2 AND role <> 'owner'`, [familyId, userId]);
  else await tx.query(
    `INSERT INTO room_members (room_id, user_id, role) SELECT id, $2, 'moderator' FROM rooms WHERE family_id = $1 AND status <> 'closed'
     ON CONFLICT (room_id, user_id) DO UPDATE SET role = 'moderator', banned_until = NULL, chat_muted_until = NULL`, [familyId, userId]);
}
/** The room goes with the family to its new owner. The earlier one, if still a member, is an elder. */
export async function moveFamilyRoom(tx: Sql, familyId: string, from: string, to: string) {
  const room = (await tx.one(`SELECT id FROM rooms WHERE family_id = $1 AND status <> 'closed' FOR UPDATE`, [familyId]))?.id as string | undefined;
  if (!room) return;
  await tx.query('UPDATE rooms SET owner_id = $2 WHERE id = $1', [room, to]);
  await tx.query(`UPDATE room_members SET role = CASE WHEN EXISTS (SELECT 1 FROM family_members WHERE family_id = $3 AND user_id = $2) THEN 'moderator' ELSE 'member' END WHERE room_id = $1 AND user_id = $2`, [room, from, familyId]);
  await tx.query(
    `INSERT INTO room_members (room_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (room_id, user_id) DO UPDATE SET role = 'owner', banned_until = NULL, chat_muted_until = NULL`, [room, to]);
}
