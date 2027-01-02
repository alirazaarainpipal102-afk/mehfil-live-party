import type { Sql } from '../common/db.js';
import { forgetGames } from '../games/games.js';
import { moveFamilyRoom } from '../rooms/family-room.js';
import { handOverLogo } from './pictures.js';
import { notify } from '../notifications/notify.js';

/** Part of deleting an account: ends friendships, blocks and membership, and empties the person's private and family messages. */
export async function forget(tx: Sql, userId: string) {
  await forgetGames(tx, userId);
  await tx.query('DELETE FROM friendships WHERE $1 IN (requester_id, addressee_id)', [userId]);
  await tx.query('DELETE FROM follows WHERE $1 IN (follower_id, followed_id)', [userId]);
  await tx.query('DELETE FROM user_blocks WHERE $1 IN (blocker_id, blocked_id)', [userId]);
  await tx.query('DELETE FROM family_requests WHERE $1 IN (user_id, invited_by)', [userId]);
  await tx.query(`UPDATE messages SET body = '', deleted_at = coalesce(deleted_at, now()) WHERE sender_id = $1 AND room_id IS NULL`, [userId]);
  // A picture that is evidence in a report stays with the report.
  await tx.query(`DELETE FROM attachments x WHERE x.user_id = $1 AND x.message_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.evidence -> 'messages' @> jsonb_build_array(jsonb_build_object('pictureId', x.id)))`, [userId]);

  await tx.query('DELETE FROM moments WHERE user_id = $1', [userId]);
  await tx.query('DELETE FROM moment_comments WHERE user_id = $1', [userId]);
  await tx.query('DELETE FROM moment_likes WHERE user_id = $1', [userId]);

  const mine = await tx.one('SELECT family_id FROM family_members WHERE user_id = $1', [userId]);
  if (!mine) return;
  const family = (await tx.one('SELECT id, name, owner_id FROM families WHERE id = $1 FOR UPDATE', [mine.family_id]))!;
  await tx.query('DELETE FROM family_members WHERE user_id = $1', [userId]);
  await tx.query(`INSERT INTO family_log (family_id, action, user_id) VALUES ($1, 'account_deleted', $2)`, [family.id, userId]);
  if (family.owner_id !== userId) return;
  // The family goes to the elder, or else the member, who has been in it longest.
  const heir = (await tx.one(`UPDATE family_members SET role = 'owner' WHERE user_id = (SELECT user_id FROM family_members WHERE family_id = $1 ORDER BY role = 'elder' DESC, joined_at, user_id LIMIT 1) RETURNING user_id`, [family.id]))?.user_id;
  if (!heir) {
    await tx.query(`UPDATE families SET status = 'closed', status_reason = 'The owner deleted the account' WHERE id = $1`, [family.id]);
    await tx.query('DELETE FROM family_requests WHERE family_id = $1', [family.id]);
    return;
  }
  await tx.query('UPDATE families SET owner_id = $2 WHERE id = $1', [family.id, heir]);
  await handOverLogo(tx, family.id, heir);
  await moveFamilyRoom(tx, family.id, userId, heir);
  await tx.query(`INSERT INTO family_log (family_id, action, user_id) VALUES ($1, 'make_owner', $2)`, [family.id, heir]);
  await notify(tx, heir, 'family', { en: { title: family.name, body: 'You are now the leader of this family.' }, ur: { title: family.name, body: 'اب آپ اس فیملی کے سربراہ ہیں۔' } }, { familyId: family.id });
}
