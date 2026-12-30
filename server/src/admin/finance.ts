import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { once, post } from '../ledger/ledger.js';
import { Wallets } from '../ledger/wallets.js';
import { Gifts } from '../content/gifts.js';
import { addStock, stockPayload } from '../money/stock.js';
import { explained } from '../money/shared.js';
import { audit } from './audit.js';

const uuid = z.uuid();
const adjustment = z.object({
  userId: z.uuid(),
  account: z.enum(['purchased_coins', 'eligible_earnings']),
  /** Positive adds, negative removes. */
  amount: z.number().int().min(-1e12).max(1e12).refine((n) => n !== 0, 'must not be zero'),
  reason: z.string().trim().min(5).max(500),
  /** The payment, ticket or transaction this corrects. */
  referenceTransaction: z.string().trim().min(3).max(100),
  requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
});
type Adjustment = z.output<typeof adjustment>;
const decision = z.object({ approve: z.boolean(), note: z.string().trim().min(3).max(500) });
const list = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).default('pending') });

@ApiTags('Admin: finance')
@Controller('v1/admin/finance')
export class FinanceController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Wallets) private readonly wallets: Wallets, @Inject(Gifts) private readonly gifts: Gifts) {}

  private post(tx: Sql, b: Adjustment, reference: string, adminId: string, approvalId?: string) {
    return post(tx, {
      type: 'adjustment', reference, adminId, reason: b.reason, detail: { referenceTransaction: b.referenceTransaction, ...(approvalId && { approvalId }) },
      entries: [
        { user: b.userId, account: b.account, amount: b.amount },
        { account: b.account === 'purchased_coins' ? 'sys_coins_issued' : 'sys_earnings_issued', amount: -b.amount },
      ],
    });
  }

  /**
   * Corrects a balance through the ledger. When one administrator's adjustments in 24 hours reach the
   * dual-approval threshold, nothing is posted until a second administrator approves.
   */
  @Post('adjustments') @Perm('wallets.adjust', { confirm: true }) @HttpCode(200)
  adjust(@Admin() a: AdminCtx, @Body({ schema: adjustment }) b: Adjustment) {
    return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'adjustment', async () => {
      // One adjustment per administrator at a time, so parallel requests cannot slip under the threshold.
      await tx.query('SELECT 1 FROM admin_accounts WHERE id = $1 FOR UPDATE', [a.id]);
      if (!await tx.one(`SELECT 1 FROM users WHERE id = $1 AND status <> 'deleted'`, [b.userId])) throw notFound('User');
      const { threshold, recent } = (await tx.one(
        `SELECT (SELECT value::text::bigint FROM app_settings WHERE key = 'dual_approval_threshold') AS threshold,
           coalesce((SELECT sum(abs(e.amount)) FROM ledger_lines e WHERE e.type = 'adjustment' AND e.admin_id = $1 AND e.user_id IS NOT NULL AND e.unit = $2
             AND e.created_at > now() - interval '24 hours' AND e.reference NOT LIKE 'approval:%'), 0) AS recent`,
        [a.id, b.account === 'purchased_coins' ? 'coin' : 'earning']))!;
      if (recent + Math.abs(b.amount) >= threshold) {
        const r = (await tx.one(`INSERT INTO approval_requests (action, payload, reason, requested_by) VALUES ('adjustment', $1, $2, $3) RETURNING id`, [b, b.reason, a.id]))!;
        await audit(tx, a, 'wallet.adjust_requested', { type: 'user', id: b.userId }, { ...b, approvalId: r.id }, b.reason);
        return { status: 'needs_approval' as const, approvalId: r.id as string };
      }
      const transactionId = await this.post(tx, b, `adjustment:${a.id}:${b.requestId}`, a.id);
      await audit(tx, a, 'wallet.adjusted', { type: 'user', id: b.userId }, { ...b, transactionId }, b.reason);
      return { status: 'posted' as const, transactionId };
    }));
  }

  @Get('approvals') @Perm('wallets.read')
  approvals(@Query({ schema: list }) q: z.output<typeof list>) {
    return this.db.query(
      `SELECT r.id, r.action, r.payload, r.reason, r.status, r.requested_at AS "requestedAt", r.decided_at AS "decidedAt", r.decision_note AS "decisionNote",
         q.name AS "requestedBy", r.requested_by AS "requestedById", d.name AS "decidedBy", u.public_id AS "userPublicId", u.username
       FROM approval_requests r JOIN admin_accounts q ON q.id = r.requested_by LEFT JOIN admin_accounts d ON d.id = r.decided_by LEFT JOIN users u ON u.id = (r.payload->>'userId')::uuid
       WHERE r.status = $1 ORDER BY r.requested_at DESC LIMIT 200`, [q.status]);
  }

  @Post('approvals/:id') @Perm('wallets.approve', { confirm: true }) @HttpCode(200)
  decide(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: decision }) b: z.output<typeof decision>) {
    return explained(this.db.tx(async (tx) => {
      const r = await tx.one('SELECT * FROM approval_requests WHERE id = $1 FOR UPDATE', [id]);
      if (!r) throw notFound('Request');
      if (r.status !== 'pending') throw conflict('already_decided', 'This request was already decided.');
      if (r.requested_by === a.id) throw forbidden('own_request', 'A different administrator must decide this.');
      if (r.action === 'gift_reversal') {
        const done = b.approve ? await this.gifts.reverse(tx, a, r.payload.giftTransactionId, { requestedBy: r.requested_by, reason: r.reason, approvalId: id }) : null;
        await tx.query('UPDATE approval_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [id, b.approve ? 'approved' : 'rejected', a.id, b.note]);
        await audit(tx, a, b.approve ? 'gift.reversal_approved' : 'gift.reversal_rejected', { type: 'user', id: r.payload.userId }, { approvalId: id, giftTransactionId: r.payload.giftTransactionId }, b.note);
        return { status: b.approve ? 'approved' : 'rejected', transactionId: done?.transactionId ?? null };
      }
      const stock = r.action === 'seller_stock' ? stockPayload.parse(r.payload) : null, p = stock ?? adjustment.parse(r.payload);
      const transactionId = !b.approve ? null : stock ? await addStock(tx, stock, `approval:${id}`, r.requested_by, id) : await this.post(tx, p as Adjustment, `approval:${id}`, r.requested_by, id);
      await tx.query('UPDATE approval_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [id, b.approve ? 'approved' : 'rejected', a.id, b.note]);
      await audit(tx, a, `${stock ? 'seller.stock' : 'wallet.adjust'}_${b.approve ? 'approved' : 'rejected'}`, { type: stock ? 'seller' : 'user', id: p.userId }, { approvalId: id, transactionId, amount: p.amount, account: p.account }, b.note);
      return { status: b.approve ? 'approved' : 'rejected', transactionId };
    }));
  }

  @Get('reconciliation') @Perm('dashboard.finance')
  reconcile() { return this.wallets.reconcile(); }
}
