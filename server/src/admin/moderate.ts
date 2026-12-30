import { z } from 'zod';
import type { AdminCtx } from '../common/access.js';
import type { Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { notify } from '../notifications/notify.js';
import { audit } from './audit.js';

export const moderation = z.object({
  action: z.enum(['warning', 'restrict_messaging', 'restrict_rooms', 'suspend', 'ban', 'lift', 'verify', 'unverify']),
  reason: z.string().trim().min(5).max(500),
  /** Leave out for a permanent ban or an open-ended suspension. Required for restrictions. */
  until: z.iso.datetime({ offset: true }).optional(),
});

/** After the transaction, a person with one of these must also leave the room they are in: `Rooms.evict()`. */
export const LEAVES_ROOM: readonly string[] = ['suspend', 'ban', 'restrict_rooms'];

/** The only way an administrator acts against an account. Checks the role, changes the account, and keeps both histories. */
export async function moderate(tx: Sql, a: AdminCtx, id: string, b: z.output<typeof moderation>, reportId?: string) {
  const need = b.action === 'verify' || b.action === 'unverify' ? 'users.verify' : 'users.moderate';
  if (!a.permissions.includes(need)) throw forbidden('forbidden', 'Your role does not allow this.');
  const restriction = b.action === 'restrict_messaging' || b.action === 'restrict_rooms';
  if (restriction && !b.until) throw bad('until_required', 'Choose when the restriction ends.');
  if (b.until && !(restriction || b.action === 'ban' || b.action === 'suspend')) throw bad('until_not_allowed', 'This action has no end time.');
  if (b.until && new Date(b.until) <= new Date()) throw bad('until_past', 'The end time must be in the future.');
  const u = await tx.one('SELECT status, status_until, messaging_blocked_until, rooms_blocked_until, verified_at FROM users WHERE id = $1 FOR UPDATE', [id]);
  if (!u) throw notFound('User');
  if (u.status === 'deleted') throw conflict('deleted', 'This account was deleted.');
  const until = b.until ?? null;
  switch (b.action) {
    case 'suspend': case 'ban':
      await tx.query('UPDATE users SET status = $2, status_until = $3, status_reason = $4 WHERE id = $1', [id, b.action === 'ban' ? 'banned' : 'suspended', until, b.reason]);
      await tx.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'blocked by administrator' WHERE user_id = $1 AND revoked_at IS NULL`, [id]);
      break;
    case 'lift':
      await tx.query(`UPDATE users SET status = 'active', status_until = NULL, status_reason = NULL, messaging_blocked_until = NULL, rooms_blocked_until = NULL WHERE id = $1`, [id]);
      break;
    case 'restrict_messaging': await tx.query('UPDATE users SET messaging_blocked_until = $2 WHERE id = $1', [id, until]); break;
    case 'restrict_rooms': await tx.query('UPDATE users SET rooms_blocked_until = $2 WHERE id = $1', [id, until]); break;
    case 'verify': await tx.query('UPDATE users SET verified_at = coalesce(verified_at, now()) WHERE id = $1', [id]); break;
    case 'unverify': await tx.query('UPDATE users SET verified_at = NULL WHERE id = $1', [id]); break;
    case 'warning':
      await notify(tx, id, 'warning', { en: { title: 'Warning from Mehfil Live', body: b.reason }, ur: { title: 'محفل لائیو کی طرف سے تنبیہ', body: b.reason } });
  }
  await tx.query('INSERT INTO moderation_actions (user_id, admin_id, action, reason, until, report_id) VALUES ($1,$2,$3,$4,$5,$6)', [id, a.id, b.action, b.reason, until, reportId ?? null]);
  await audit(tx, a, `user.${b.action}`, { type: 'user', id }, { before: u, until, ...(reportId && { reportId }) }, b.reason);
}
