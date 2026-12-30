import { z } from 'zod';
import type { Sql } from '../common/db.js';
import { bad } from '../common/errors.js';

export const assignment = z.object({ /** null: nobody. */ adminId: z.uuid().nullable() });

/** Active administrators whose roles include a permission. */
export const staffWith = (db: Sql, permission: string) => db.query<{ id: string; name: string }>(
  `SELECT a.id, a.name FROM admin_accounts a WHERE a.status = 'active' AND EXISTS (
     SELECT 1 FROM admin_account_roles r JOIN admin_role_permissions p USING (role_key) WHERE r.admin_id = a.id AND p.permission_key = $1) ORDER BY a.name`, [permission]);

export async function requireStaff(db: Sql, permission: string, id: string) {
  const s = (await staffWith(db, permission)).find((x) => x.id === id);
  if (!s) throw bad('not_staff', 'This administrator cannot take this work.');
  return s;
}
