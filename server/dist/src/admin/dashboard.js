var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm } from '../common/access.js';
import { Db } from '../common/db.js';
/** Calendar days in Pakistan time, both included. */
const range = z.object({ from: z.iso.date(), to: z.iso.date() })
    .refine((r) => r.from <= r.to, 'from must not be after to')
    .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 864e5 <= 366, 'choose at most 366 days');
const RANGE = `($1::date::timestamp AT TIME ZONE 'Asia/Karachi') AND (($2::date + 1)::timestamp AT TIME ZONE 'Asia/Karachi') - interval '1 microsecond'`;
let DashboardController = class DashboardController {
    db;
    constructor(db) {
        this.db = db;
    }
    /** Every number is counted from database records at the time of the request. */
    async stats(a, r) {
        const args = [r.from, r.to];
        const money = a.permissions.includes('dashboard.finance');
        const [now, period, daily, finance, financePeriod, financeDaily] = await Promise.all([
            this.db.one(`SELECT
        (SELECT count(*)::int FROM users WHERE status <> 'deleted') AS "registeredUsers",
        (SELECT count(*)::int FROM users u WHERE u.last_seen_at > now() - interval '5 minutes') AS "onlineUsers",
        (SELECT count(*)::int FROM users WHERE created_at >= (now() AT TIME ZONE 'Asia/Karachi')::date::timestamp AT TIME ZONE 'Asia/Karachi') AS "newToday",
        (SELECT count(*)::int FROM user_active_days WHERE day = (now() AT TIME ZONE 'Asia/Karachi')::date) AS "dailyActive",
        (SELECT count(DISTINCT user_id)::int FROM user_active_days WHERE day > (now() AT TIME ZONE 'Asia/Karachi')::date - 30) AS "monthlyActive",
        (SELECT count(*)::int FROM rooms WHERE status <> 'closed') AS "rooms",
        (SELECT count(*)::int FROM rooms WHERE status = 'live') AS "liveRooms",
        (SELECT count(*)::int FROM hosts WHERE status = 'approved') AS "hosts",
        (SELECT count(*)::int FROM agencies WHERE status = 'approved') AS "agencies",
        (SELECT count(*)::int FROM sellers WHERE status = 'approved') AS "coinSellers",
        (SELECT count(DISTINCT user_id)::int FROM memberships WHERE vip_level IS NOT NULL AND now() BETWEEN starts_at AND ends_at) AS "vipMembers",
        (SELECT count(DISTINCT user_id)::int FROM memberships WHERE svip_level IS NOT NULL AND now() BETWEEN starts_at AND ends_at) AS "svipMembers",
        (SELECT count(*)::int FROM golden_glory_completions) AS "goldenGloryHolders"`),
            this.db.one(`SELECT
        (SELECT count(*)::int FROM users WHERE created_at BETWEEN ${RANGE}) AS "newUsers",
        (SELECT count(DISTINCT user_id)::int FROM user_active_days WHERE day BETWEEN $1 AND $2) AS "activeUsers",
        (SELECT coalesce(sum(quantity), 0) FROM gift_transactions WHERE status = 'completed' AND created_at BETWEEN ${RANGE}) AS "giftsSent",
        (SELECT count(DISTINCT receiver_id)::int FROM gift_transactions WHERE status = 'completed' AND created_at BETWEEN ${RANGE}) AS "giftReceivers"`, args),
            this.db.query(`SELECT d::date AS day,
          (SELECT count(*)::int FROM users WHERE created_at >= d::timestamp AT TIME ZONE 'Asia/Karachi' AND created_at < (d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Karachi') AS "newUsers",
          (SELECT count(*)::int FROM user_active_days x WHERE x.day = d::date) AS "activeUsers"
        FROM generate_series($1::date::timestamp, $2::date::timestamp, interval '1 day') d ORDER BY 1`, args),
            money ? this.db.one(`SELECT
        (SELECT coalesce(sum(balance), 0) FROM accounts WHERE kind = 'purchased_coins') AS "purchasedCoins",
        (SELECT coalesce(sum(balance), 0) FROM accounts WHERE kind = 'eligible_earnings') AS "eligibleEarnings",
        (SELECT coalesce(sum(balance), 0) FROM accounts WHERE kind = 'pending_earnings') AS "pendingEarnings",
        (SELECT coalesce(sum(balance), 0) FROM accounts WHERE kind = 'reserved_withdrawal') AS "reservedForWithdrawal",
        (SELECT count(*)::int FROM withdrawals WHERE status IN ('pending','under_review','approved','processing')) AS "pendingWithdrawals",
        (SELECT count(*)::int FROM recharge_orders WHERE status IN ('pending','under_review')) AS "pendingRecharges"`) : null,
            money ? this.db.one(`SELECT
        (SELECT coalesce(sum(o.price_paisa), 0) FROM recharge_orders o JOIN ledger_transactions t ON t.id = o.ledger_transaction_id WHERE o.status = 'paid' AND t.created_at BETWEEN ${RANGE}) AS "rechargePaisa",
        (SELECT coalesce(sum(total_coins), 0) FROM gift_transactions WHERE status = 'completed' AND created_at BETWEEN ${RANGE}) AS "giftCoins",
        (SELECT count(*)::int FROM withdrawals w JOIN ledger_transactions t ON t.id = w.settle_transaction_id WHERE w.status = 'completed' AND t.created_at BETWEEN ${RANGE}) AS "completedWithdrawals",
        (SELECT coalesce(sum(usd_cents), 0) FROM withdrawals w JOIN ledger_transactions t ON t.id = w.settle_transaction_id WHERE w.status = 'completed' AND t.created_at BETWEEN ${RANGE}) AS "withdrawnUsdCents",
        (SELECT count(*)::int FROM ledger_transactions WHERE created_at BETWEEN ${RANGE}) AS "ledgerTransactions"`, args) : null,
            money ? this.db.query(`SELECT d::date AS day,
          (SELECT coalesce(sum(o.price_paisa), 0) FROM recharge_orders o JOIN ledger_transactions t ON t.id = o.ledger_transaction_id
            WHERE o.status = 'paid' AND t.created_at >= d::timestamp AT TIME ZONE 'Asia/Karachi' AND t.created_at < (d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Karachi') AS "rechargePaisa",
          (SELECT coalesce(sum(total_coins), 0) FROM gift_transactions g
            WHERE g.status = 'completed' AND g.created_at >= d::timestamp AT TIME ZONE 'Asia/Karachi' AND g.created_at < (d + interval '1 day')::timestamp AT TIME ZONE 'Asia/Karachi') AS "giftCoins"
        FROM generate_series($1::date::timestamp, $2::date::timestamp, interval '1 day') d ORDER BY 1`, args) : null,
        ]);
        return { generatedAt: new Date(), range: r, now, period, daily, finance: finance && { now: finance, period: financePeriod, daily: financeDaily } };
    }
};
__decorate([
    Get(),
    Perm('dashboard.read'),
    __param(0, Admin()),
    __param(1, Query({ schema: range }))
], DashboardController.prototype, "stats", null);
DashboardController = __decorate([
    ApiTags('Admin: dashboard'),
    Controller('v1/admin/dashboard'),
    __param(0, Inject(Db))
], DashboardController);
export { DashboardController };
