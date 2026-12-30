import type { AdminCtx } from '../common/access.js';
import type { Sql } from '../common/db.js';

/** Written in the same database transaction as the change, so neither exists without the other. */
export const audit = (tx: Sql, a: Pick<AdminCtx, 'id' | 'ip'>, action: string, target: { type: string; id: string }, detail: object = {}, reason?: string) =>
  tx.query('INSERT INTO audit_logs (admin_id, action, target_type, target_id, reason, detail, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [a.id, action, target.type, target.id, reason ?? null, detail, a.ip]);
