import { z } from 'zod';
import type { Sql } from '../common/db.js';
import { isDuplicate } from '../common/db.js';
import { bad, conflict } from '../common/errors.js';
import { notify as send } from '../notifications/notify.js';

export const uuid = z.uuid();
export const requestId = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
export const reason = z.string().trim().min(5).max(500);
/** Bank and wallet references are compared without spaces, dashes or letter case, so "tid 123-456" and "TID123456" are one payment. */
export const paymentReference = z.string().max(80).transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '')).pipe(z.string().min(6, 'is too short').max(40));
export const paisa = z.number().int().min(1).max(1e12);
/** The price of coins at a rate given in coins for PKR 1,000. */
export const priceAt = (coins: number, per1000: number) => Math.round((coins * 100_000) / per1000);

export const page = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) };
export const period = { from: z.iso.date().optional(), to: z.iso.date().optional() };
export const search = z.string().trim().max(60).default('');
/** SQL: a timestamp inside optional Pakistan calendar days, both included. */
export const inPeriod = (column: string, from: string, to: string) =>
  `(${from}::date IS NULL OR ${column} >= ${from}::date::timestamp AT TIME ZONE 'Asia/Karachi') AND (${to}::date IS NULL OR ${column} < (${to}::date + 1)::timestamp AT TIME ZONE 'Asia/Karachi')`;
export const TODAY = `(now() AT TIME ZONE 'Asia/Karachi')::date::timestamp AT TIME ZONE 'Asia/Karachi'`;
export const EXPORT_LIMIT = 5000;
export const exportable = <T>(rows: T[]) => {
  if (rows.length > EXPORT_LIMIT) throw bad('too_many_rows', `More than ${EXPORT_LIMIT} records. Choose fewer days.`);
  return rows;
};
/** Turns `count(*) OVER ()` rows into one page. */
export const paged = (rows: Record<string, any>[], pageNo: number) => ({ total: (rows[0]?.total ?? 0) as number, page: pageNo, rows: rows.map(({ total: _, ...r }) => r) });

const NUMBERS = ['earnings_per_usd', 'paisa_per_usd', 'min_withdrawal_earnings', 'official_withdrawal_hours', 'dual_approval_threshold', 'recharge_dual_approval_coins', 'withdrawal_dual_approval_cents',
  'official_coins_per_1000_pkr', 'seller_coins_per_1000_pkr', 'wholesale_coins_per_1000_pkr'] as const;
const SWITCHES = ['payments_enabled', 'withdrawals_enabled', 'seller_trading_enabled'] as const;
export type MoneySettings = Record<(typeof NUMBERS)[number], number> & Record<(typeof SWITCHES)[number], boolean>;
export async function moneySettings(sql: Sql): Promise<MoneySettings> {
  const rows = await sql.query('SELECT key, value FROM app_settings WHERE key = ANY($1)', [[...NUMBERS, ...SWITCHES]]);
  // A missing or damaged switch counts as off; a missing number stops the request.
  const of = (k: string) => { const v = rows.find((r) => r.key === k)?.value; return typeof v === 'string' ? JSON.parse(v) : v; };
  const numbers = NUMBERS.map((k) => { const v = of(k); if (!Number.isSafeInteger(v) || v <= 0) throw new Error(`setting ${k} is not valid`); return [k, v]; });
  return Object.fromEntries([...numbers, ...SWITCHES.map((k) => [k, of(k) === true])]) as MoneySettings;
}

/**
 * Call after changing a rate or the receiver's share of gifts. Coins bought at the cheapest rate, sent as gifts and
 * withdrawn must return clearly less money than they cost, or people could draw money out of the platform in a circle.
 */
export async function checkEconomy(tx: Sql) {
  const s = await moneySettings(tx), share = (await tx.one(`SELECT value::text::int AS n FROM app_settings WHERE key = 'gift_receiver_share_bps'`))!.n as number;
  if (s.official_coins_per_1000_pkr > s.seller_coins_per_1000_pkr || s.seller_coins_per_1000_pkr > s.wholesale_coins_per_1000_pkr) throw conflict('rates_out_of_order', 'For the same money the app must give the fewest coins, a seller more, and wholesale the most.');
  const back = (((s.wholesale_coins_per_1000_pkr * share) / 10_000 / s.earnings_per_usd) * s.paisa_per_usd) / 100;
  if (back > 800) throw conflict('rates_lose_money', `With these numbers, coins bought for PKR 1,000 could be withdrawn again as PKR ${Math.round(back).toLocaleString('en')}. The most allowed is PKR 800.`);
}

/** Titles and bodies as pairs; see notifications/notify.ts. */
export const notify = (tx: Sql, userId: string, kind: string, { en, ur }: { en: [string, string]; ur: [string, string] }, data: Record<string, string> = {}) =>
  send(tx, userId, kind, { en: { title: en[0], body: en[1] }, ur: { title: ur[0], body: ur[1] } }, data);

/** Waits for other money decisions about the same person, so limits that add up a day cannot be raced past. */
export const lockUser = (tx: Sql, userId: string) => tx.one('SELECT id, status FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);

const ONCE: Record<string, [string, string]> = {
  recharge_packages_play_product_id_key: ['product_used', 'Another package has this Google Play product.'],
  payments_reference_once: ['reference_used', 'This payment reference already bought coins.'],
  seller_stock_payment_once: ['reference_used', 'This payment reference already bought stock.'],
  withdrawals_reference_once: ['reference_used', 'This payment reference was already used for another withdrawal.'],
  seller_settlements_payment_reference_key: ['reference_used', 'This payment reference was already used for another settlement.'],
  withdrawals_one_open: ['withdrawal_open', 'You already have an open withdrawal.'],
  sellers_seller_code_key: ['code_taken', 'Another seller has this ID.'],
  payments_receipt_file_id_key: ['file_used', 'This picture is already attached to another payment.'],
  withdrawals_proof_file_id_key: ['file_used', 'This picture is already attached to another payment.'],
  seller_complaints_tx_once: ['complaint_open', 'A complaint about this is already open.'],
  seller_complaints_withdrawal_once: ['complaint_open', 'A complaint about this is already open.'],
};
/** Explains database uniqueness rules in words. */
export async function explained<R>(work: Promise<R>): Promise<R> {
  try { return await work; } catch (e) {
    const known = isDuplicate(e) && ONCE[(e as { constraint?: string }).constraint ?? ''];
    if (known) throw conflict(...known);
    throw e;
  }
}
