var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm } from '../common/access.js';
import { Db } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { once, post } from '../ledger/ledger.js';
import { Wallets } from '../ledger/wallets.js';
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
const decision = z.object({ approve: z.boolean(), note: z.string().trim().min(3).max(500) });
const list = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).default('pending') });
let FinanceController = class FinanceController {
    db;
    wallets;
    constructor(db, wallets) {
        this.db = db;
        this.wallets = wallets;
    }
    post(tx, b, reference, adminId, approvalId) {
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
    adjust(a, b) {
        return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'adjustment', async () => {
            // One adjustment per administrator at a time, so parallel requests cannot slip under the threshold.
            await tx.query('SELECT 1 FROM admin_accounts WHERE id = $1 FOR UPDATE', [a.id]);
            if (!await tx.one(`SELECT 1 FROM users WHERE id = $1 AND status <> 'deleted'`, [b.userId]))
                throw notFound('User');
            const { threshold, recent } = (await tx.one(`SELECT (SELECT value::text::bigint FROM app_settings WHERE key = 'dual_approval_threshold') AS threshold,
           coalesce((SELECT sum(abs(e.amount)) FROM ledger_lines e WHERE e.type = 'adjustment' AND e.admin_id = $1 AND e.user_id IS NOT NULL AND e.unit = $2
             AND e.created_at > now() - interval '24 hours' AND e.reference NOT LIKE 'approval:%'), 0) AS recent`, [a.id, b.account === 'purchased_coins' ? 'coin' : 'earning']));
            if (recent + Math.abs(b.amount) >= threshold) {
                const r = (await tx.one(`INSERT INTO approval_requests (action, payload, reason, requested_by) VALUES ('adjustment', $1, $2, $3) RETURNING id`, [b, b.reason, a.id]));
                await audit(tx, a, 'wallet.adjust_requested', { type: 'user', id: b.userId }, { ...b, approvalId: r.id }, b.reason);
                return { status: 'needs_approval', approvalId: r.id };
            }
            const transactionId = await this.post(tx, b, `adjustment:${a.id}:${b.requestId}`, a.id);
            await audit(tx, a, 'wallet.adjusted', { type: 'user', id: b.userId }, { ...b, transactionId }, b.reason);
            return { status: 'posted', transactionId };
        }));
    }
    approvals(q) {
        return this.db.query(`SELECT r.id, r.action, r.payload, r.reason, r.status, r.requested_at AS "requestedAt", r.decided_at AS "decidedAt", r.decision_note AS "decisionNote",
         q.name AS "requestedBy", r.requested_by AS "requestedById", d.name AS "decidedBy", u.public_id AS "userPublicId", u.username
       FROM approval_requests r JOIN admin_accounts q ON q.id = r.requested_by LEFT JOIN admin_accounts d ON d.id = r.decided_by LEFT JOIN users u ON u.id = (r.payload->>'userId')::uuid
       WHERE r.status = $1 ORDER BY r.requested_at DESC LIMIT 200`, [q.status]);
    }
    decide(a, id, b) {
        return this.db.tx(async (tx) => {
            const r = await tx.one('SELECT * FROM approval_requests WHERE id = $1 FOR UPDATE', [id]);
            if (!r)
                throw notFound('Request');
            if (r.status !== 'pending')
                throw conflict('already_decided', 'This request was already decided.');
            if (r.requested_by === a.id)
                throw forbidden('own_request', 'A different administrator must decide this.');
            const p = adjustment.parse(r.payload);
            const transactionId = b.approve ? await this.post(tx, p, `approval:${id}`, r.requested_by, id) : null;
            await tx.query('UPDATE approval_requests SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4 WHERE id = $1', [id, b.approve ? 'approved' : 'rejected', a.id, b.note]);
            await audit(tx, a, b.approve ? 'wallet.adjust_approved' : 'wallet.adjust_rejected', { type: 'user', id: p.userId }, { approvalId: id, transactionId, amount: p.amount, account: p.account }, b.note);
            return { status: b.approve ? 'approved' : 'rejected', transactionId };
        });
    }
    reconcile() { return this.wallets.reconcile(); }
};
__decorate([
    Post('adjustments'),
    Perm('wallets.adjust', { confirm: true }),
    HttpCode(200),
    __param(0, Admin()),
    __param(1, Body({ schema: adjustment }))
], FinanceController.prototype, "adjust", null);
__decorate([
    Get('approvals'),
    Perm('wallets.read'),
    __param(0, Query({ schema: list }))
], FinanceController.prototype, "approvals", null);
__decorate([
    Post('approvals/:id'),
    Perm('wallets.approve', { confirm: true }),
    HttpCode(200),
    __param(0, Admin()),
    __param(1, Param('id', { schema: uuid })),
    __param(2, Body({ schema: decision }))
], FinanceController.prototype, "decide", null);
__decorate([
    Get('reconciliation'),
    Perm('dashboard.finance')
], FinanceController.prototype, "reconcile", null);
FinanceController = __decorate([
    ApiTags('Admin: finance'),
    Controller('v1/admin/finance'),
    __param(0, Inject(Db)),
    __param(1, Inject(Wallets))
], FinanceController);
export { FinanceController };
