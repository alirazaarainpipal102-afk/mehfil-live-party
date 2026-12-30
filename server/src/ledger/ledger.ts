import { type Sql, isDuplicate } from '../common/db.js';
import { conflict } from '../common/errors.js';

export type UserAccount = 'purchased_coins' | 'seller_inventory' | 'eligible_earnings' | 'pending_earnings' | 'reserved_withdrawal';
export type SystemAccount = 'sys_coins_issued' | 'sys_coins_spent' | 'sys_earnings_issued' | 'sys_earnings_paid';
export type Entry = { user: string; account: UserAccount; amount: number } | { user?: undefined; account: SystemAccount; amount: number };
export interface Posting { type: string; reference: string; entries: Entry[]; adminId?: string; reason?: string; reverses?: string; detail?: object }

/**
 * The only code that moves money. Entries must sum to zero in coins and, separately, in earnings;
 * the database checks this again at commit, refuses overdrafts and refuses a reference used before.
 */
export async function post(tx: Sql, p: Posting): Promise<string> {
  if (!p.entries.length || p.entries.some((e) => !Number.isSafeInteger(e.amount) || e.amount === 0)) throw new Error('invalid ledger entries');
  const users = p.entries.filter((e) => e.user);
  if (users.length) {
    const args = [users.map((e) => e.user), users.map((e) => e.account)];
    await tx.query(`INSERT INTO accounts (user_id, kind) SELECT DISTINCT u, k FROM unnest($1::uuid[], $2::text[]) AS t(u, k) ORDER BY 1, 2 ON CONFLICT DO NOTHING`, args);
    // Always locked in the same order, so two gifts in opposite directions cannot deadlock.
    await tx.query(`SELECT a.id FROM accounts a WHERE (a.user_id, a.kind) IN (SELECT u, k FROM unnest($1::uuid[], $2::text[]) AS t(u, k)) ORDER BY a.id FOR UPDATE`, args);
  }
  let id: string;
  try {
    id = (await tx.one(
      `INSERT INTO ledger_transactions (type, reference, admin_id, reason, reverses, detail) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [p.type, p.reference, p.adminId ?? null, p.reason ?? null, p.reverses ?? null, p.detail ?? {}]))!.id;
  } catch (e) {
    if (isDuplicate(e)) throw conflict('already_processed', 'This transaction was already processed.');
    throw e;
  }
  // Credits first, so a transfer within one account never looks like an overdraft halfway.
  for (const e of [...p.entries].sort((a, b) => b.amount - a.amount)) {
    await tx.query(
      `INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT $1, id, $4 FROM accounts WHERE kind = $3 AND user_id IS NOT DISTINCT FROM $2::uuid`,
      [id, e.user ?? null, e.account, e.amount]);
  }
  return id;
}

/** Runs a money request once per (actor, key). A repeat returns the first result, even when both arrive together. */
export async function once<R extends object>(tx: Sql, actor: string, key: string, operation: string, fn: () => Promise<R>): Promise<R> {
  const mine = await tx.one('INSERT INTO idempotency_keys (actor, key, operation) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING key', [actor, key, operation]);
  if (!mine) {
    const prev = (await tx.one('SELECT operation, result FROM idempotency_keys WHERE actor = $1 AND key = $2', [actor, key]))!;
    if (prev.operation !== operation) throw conflict('request_id_used', 'This request id was used for something else.');
    return prev.result as R;
  }
  const result = await fn();
  await tx.query('UPDATE idempotency_keys SET result = $3 WHERE actor = $1 AND key = $2', [actor, key, JSON.stringify(result)]);
  return result;
}
