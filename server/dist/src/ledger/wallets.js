var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import { Db } from '../common/db.js';
let Wallets = class Wallets {
    db;
    constructor(db) {
        this.db = db;
    }
    async balances(userId) {
        const rows = await this.db.query('SELECT kind, balance FROM accounts WHERE user_id = $1', [userId]);
        const of = (k) => rows.find((r) => r.kind === k)?.balance ?? 0;
        return {
            purchasedCoins: of('purchased_coins'), eligibleEarnings: of('eligible_earnings'), pendingEarnings: of('pending_earnings'),
            reservedForWithdrawal: of('reserved_withdrawal'), sellerInventory: of('seller_inventory'),
        };
    }
    /** Newest first. Pass the last id as `before` for the next page. */
    history(userId, q) {
        return this.db.query(`SELECT id, transaction_id AS "transactionId", kind AS account, unit, amount, balance_after AS "balanceAfter", type, reference, reason, created_at AS "createdAt"
       FROM ledger_lines WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2) AND ($3::text IS NULL OR unit = $3) ORDER BY id DESC LIMIT $4`, [userId, q.before ?? null, q.unit ?? null, q.limit]);
    }
    /** Recomputes everything from ledger entries and compares it with stored balances. */
    async reconcile() {
        const accounts = await this.db.query(`SELECT a.kind, a.unit, count(DISTINCT a.id)::int AS accounts, coalesce(sum(e.amount), 0) AS "entriesTotal"
       FROM accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id GROUP BY 1, 2 ORDER BY 2, 1`);
        const mismatches = await this.db.query(`SELECT a.id, a.user_id AS "userId", a.kind, a.balance, coalesce(sum(e.amount), 0) AS "entriesTotal"
       FROM accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id WHERE a.user_id IS NOT NULL
       GROUP BY a.id HAVING a.balance <> coalesce(sum(e.amount), 0) LIMIT 100`);
        const unbalanced = await this.db.query(`SELECT transaction_id AS "transactionId", unit, sum(amount) AS difference FROM ledger_lines GROUP BY 1, 2 HAVING sum(amount) <> 0 LIMIT 100`);
        return { checkedAt: new Date(), healthy: !mismatches.length && !unbalanced.length, accounts, mismatches, unbalanced };
    }
};
Wallets = __decorate([
    Injectable(),
    __param(0, Inject(Db))
], Wallets);
export { Wallets };
