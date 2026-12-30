import type { Sql } from '../common/db.js';

export interface Text { title: string; body: string }

/** Puts a message in one person's inbox, in their language. The worker then pushes it to their phones. Call it inside the transaction it reports on. */
export const notify = (tx: Sql, userId: string, kind: string, text: { en: Text; ur: Text }, data: Record<string, string> = {}) =>
  tx.query(
    `INSERT INTO notifications (user_id, kind, title, body, data)
     SELECT user_id, $2, CASE language WHEN 'ur' THEN $5 ELSE $3 END, CASE language WHEN 'ur' THEN $6 ELSE $4 END, $7 FROM profiles WHERE user_id = $1`,
    [userId, kind, text.en.title, text.en.body, text.ur.title, text.ur.body, data]);

/** The same, but not again within a day, so that pressing a button many times does not fill somebody's inbox. */
export async function notifyOnce(tx: Sql, userId: string, kind: string, text: { en: Text; ur: Text }, data: Record<string, string>) {
  if (!(await tx.one(`SELECT 1 FROM notifications WHERE user_id = $1 AND kind = $2 AND data = $3::jsonb AND created_at > now() - interval '1 day' LIMIT 1`, [userId, kind, data]))) await notify(tx, userId, kind, text, data);
}
