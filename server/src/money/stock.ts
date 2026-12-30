import { z } from 'zod';
import type { Sql } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { post } from '../ledger/ledger.js';

/** Stock waiting for a second administrator. The first four names match a balance adjustment, so both show on the Approvals page. */
export const stockPayload = z.object({
  userId: z.uuid(), account: z.literal('seller_inventory'), amount: z.number().int().positive(), referenceTransaction: z.string(),
  paidCoins: z.number().int().positive(), commissionCoins: z.number().int().min(0), pricePaisa: z.number().int().positive(), reason: z.string(),
});
export type StockPayload = z.output<typeof stockPayload>;

/** Puts coins the seller paid for, plus commission, into the seller's inventory. */
export async function addStock(tx: Sql, p: StockPayload, reference: string, adminId: string, approvalId?: string) {
  const s = await tx.one('SELECT status FROM sellers WHERE user_id = $1 FOR UPDATE', [p.userId]);
  if (!s) throw notFound('Seller');
  if (s.status !== 'approved') throw conflict('seller_not_active', 'This seller is not active.');
  const ledger = await post(tx, {
    type: 'seller_stock', reference, adminId, reason: p.reason, detail: { paymentReference: p.referenceTransaction, commissionCoins: p.commissionCoins, pricePaisa: p.pricePaisa, ...(approvalId && { approvalId }) },
    entries: [{ user: p.userId, account: 'seller_inventory', amount: p.amount }, { account: 'sys_coins_issued', amount: -p.amount }],
  });
  await tx.query(`INSERT INTO seller_transactions (seller_id, kind, coins, commission_coins, price_paisa, payment_reference, note, admin_id, approval_id, ledger_transaction_id) VALUES ($1,'stock_in',$2,$3,$4,$5,$6,$7,$8,$9)`,
    [p.userId, p.amount, p.commissionCoins, p.pricePaisa, p.referenceTransaction, p.reason, adminId, approvalId ?? null, ledger]);
  return ledger;
}
