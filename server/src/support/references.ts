import type { AdminCtx } from '../common/access.js';
import type { Row, Sql } from '../common/db.js';

/**
 * What a transaction reference given by a user points to, limited to that person's own records and to what the
 * administrator's role may see. Payout account details are left to the withdrawals module.
 */
export async function findReference(db: Sql, a: AdminCtx, userId: string, reference: string | null) {
  if (!reference) return null;
  const can = (p: string) => a.permissions.includes(p), found: Row[] = [];
  if (can('recharge.read')) found.push(...await db.query(
    `SELECT DISTINCT 'recharge' AS type, o.id, o.status, o.coins, o.price_paisa AS "pricePaisa", o.created_at AS "createdAt" FROM recharge_orders o LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.user_id = $1 AND (o.id::text = lower($2) OR p.provider_reference = $2) LIMIT 5`, [userId, reference]));
  if (can('withdrawals.read')) found.push(...await db.query(
    `SELECT 'withdrawal' AS type, id, status, earnings, usd_cents AS "usdCents", created_at AS "createdAt" FROM withdrawals
     WHERE user_id = $1 AND (id::text = lower($2) OR payment_reference = $2) LIMIT 5`, [userId, reference]));
  if (can('wallets.read')) found.push(...await db.query(
    `SELECT 'ledger' AS type, transaction_id AS id, type AS status, unit, amount, created_at AS "createdAt" FROM ledger_lines
     WHERE user_id = $1 AND (transaction_id::text = lower($2) OR reference = $2) LIMIT 10`, [userId, reference]));
  return { reference, found };
}
