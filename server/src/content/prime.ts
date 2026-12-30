import type { Sql } from '../common/db.js';

const DAYS = 30, REF = 'prime', BADGE = `(SELECT badge_id FROM builtin_badges WHERE key = 'prime')`;

/** Whoever sends a Prime Set gift wears the Prime badge for 30 days from their last one. The caller holds lockBag for the sender. */
export async function primeBadge(tx: Sql, userId: string) {
  const own = await tx.one(`UPDATE inventory SET expires_at = now() + interval '${DAYS} days' WHERE user_id = $1 AND source = 'game' AND source_reference = '${REF}' AND revoked_at IS NULL AND expires_at > now() RETURNING id`, [userId]);
  if (!own) await tx.query(`INSERT INTO inventory (user_id, badge_id, source, source_reference, expires_at, equipped) VALUES ($1, ${BADGE}, 'game', '${REF}', now() + interval '${DAYS} days', true)`, [userId]);
  return !own;
}

/** After a reversed Prime gift the badge lasts only as long as the gifts that are left allow. */
export async function primeReversed(tx: Sql, userId: string) {
  await tx.query(
    `UPDATE inventory i SET expires_at = CASE WHEN x.last IS NULL THEN i.expires_at ELSE x.last + interval '${DAYS} days' END, revoked_at = CASE WHEN x.last IS NULL THEN now() END, equipped = i.equipped AND x.last IS NOT NULL
     FROM (SELECT max(t.created_at) AS last FROM gift_transactions t JOIN gifts g ON g.id = t.gift_id WHERE t.sender_id = $1 AND t.status = 'completed' AND g.category = 'prime' AND t.created_at > now() - interval '${DAYS} days') x
     WHERE i.user_id = $1 AND i.source = 'game' AND i.source_reference = '${REF}' AND i.revoked_at IS NULL AND i.expires_at > now()`, [userId]);
}
