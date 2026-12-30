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
import { Admin, BLOCKED, Perm } from '../common/access.js';
import { Db } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { Wallets } from '../ledger/wallets.js';
import { audit } from './audit.js';
const uuid = z.uuid();
const search = z.object({
    q: z.string().trim().max(60).default(''), status: z.enum(['active', 'suspended', 'banned', 'deleted']).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const ledgerQuery = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30), unit: z.enum(['coin', 'earning']).optional() });
const moderation = z.object({
    action: z.enum(['warning', 'restrict_messaging', 'restrict_rooms', 'suspend', 'ban', 'lift', 'verify', 'unverify']),
    reason: z.string().trim().min(5).max(500),
    /** Leave out for a permanent ban or an open-ended suspension. Required for restrictions. */
    until: z.iso.datetime({ offset: true }).optional(),
});
const mask = (p) => p && `${p.slice(0, 4)}•••••${p.slice(-2)}`;
let AdminUsersController = class AdminUsersController {
    db;
    wallets;
    constructor(db, wallets) {
        this.db = db;
        this.wallets = wallets;
    }
    /** Finds by ID number, username, display name, or phone when the role allows it. */
    async list(a, s) {
        const phones = a.permissions.includes('users.phone');
        const like = `%${s.q.replace(/[\\%_]/g, '\\$&')}%`;
        const where = `($1 = '' OR u.public_id::text = $1 OR u.username::text ILIKE $2 OR p.display_name ILIKE $2 OR ($3 AND length($1) >= 5 AND u.phone LIKE $2)) AND ($4::text IS NULL OR u.status = $4)`;
        const args = [s.q, like, phones, s.status ?? null];
        const [rows, total] = await Promise.all([
            this.db.query(`SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName", p.photo_url AS "photoUrl", u.phone, u.status, u.status_until AS "statusUntil", ${BLOCKED} AS blocked,
           u.verified_at IS NOT NULL AS verified, p.level, u.created_at AS "createdAt", u.last_seen_at AS "lastSeenAt"
         FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where} ORDER BY u.created_at DESC, u.id LIMIT $5 OFFSET $6`, [...args, s.limit, (s.page - 1) * s.limit]),
            this.db.one(`SELECT count(*)::int AS n FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where}`, args),
        ]);
        return { total: total.n, page: s.page, users: rows.map((r) => ({ ...r, phone: phones ? r.phone : mask(r.phone) })) };
    }
    async detail(a, id) {
        const u = await this.db.one(`SELECT u.id, u.public_id AS "publicId", u.username, u.phone, u.email, u.status, u.status_until AS "statusUntil", u.status_reason AS "statusReason", ${BLOCKED} AS blocked,
         u.messaging_blocked_until AS "messagingBlockedUntil", u.rooms_blocked_until AS "roomsBlockedUntil", u.verified_at AS "verifiedAt", u.last_seen_at AS "lastSeenAt", u.created_at AS "createdAt",
         p.display_name AS "displayName", p.bio, p.photo_url AS "photoUrl", p.country, p.gender, p.birth_date AS "birthDate", p.level, p.experience,
         ARRAY(SELECT provider FROM user_identities i WHERE i.user_id = u.id) AS "signInProviders",
         (SELECT max(vip_level) FROM memberships m WHERE m.user_id = u.id AND now() BETWEEN starts_at AND ends_at) AS "vipLevel",
         (SELECT max(svip_level) FROM memberships m WHERE m.user_id = u.id AND now() BETWEEN starts_at AND ends_at) AS "svipLevel",
         (SELECT f.name FROM family_members fm JOIN families f ON f.id = fm.family_id WHERE fm.user_id = u.id) AS family,
         (SELECT count(*)::int FROM golden_glory_collections g WHERE g.user_id = u.id) AS "goldenGloryGifts",
         EXISTS (SELECT 1 FROM golden_glory_completions g WHERE g.user_id = u.id) AS "goldenGloryComplete",
         (SELECT count(*)::int FROM room_visits v WHERE v.user_id = u.id) AS "roomVisits",
         (SELECT count(*)::int FROM reports r WHERE r.target_user_id = u.id) AS "reportsAgainst"
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [id]);
        if (!u)
            throw notFound('User');
        const personal = a.permissions.includes('users.phone'), money = a.permissions.includes('wallets.read');
        const [history, sessions, gifts, wallet] = await Promise.all([
            this.db.query(`SELECT m.id, m.action, m.reason, m.until, m.at, a.name AS "adminName" FROM moderation_actions m JOIN admin_accounts a ON a.id = m.admin_id WHERE m.user_id = $1 ORDER BY m.id DESC LIMIT 50`, [id]),
            this.db.query(`SELECT id, device_name AS "deviceName", host(ip) AS ip, created_at AS "createdAt", last_used_at AS "lastUsedAt" FROM sessions WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC LIMIT 20`, [id]),
            this.db.one(`SELECT coalesce(sum(quantity) FILTER (WHERE sender_id = $1), 0) AS sent, coalesce(sum(quantity) FILTER (WHERE receiver_id = $1), 0) AS received FROM gift_transactions WHERE (sender_id = $1 OR receiver_id = $1) AND status = 'completed'`, [id]),
            money ? this.wallets.balances(id) : null,
        ]);
        return { ...u, phone: personal ? u.phone : mask(u.phone), email: personal ? u.email : null, birthDate: personal ? u.birthDate : null, moderation: history, sessions: personal ? sessions : null, gifts, wallet };
    }
    ledger(id, q) { return this.wallets.history(id, q); }
    async moderate(a, id, b) {
        const need = b.action === 'verify' || b.action === 'unverify' ? 'users.verify' : 'users.moderate';
        if (!a.permissions.includes(need))
            throw forbidden('forbidden', 'Your role does not allow this.');
        const restriction = b.action === 'restrict_messaging' || b.action === 'restrict_rooms';
        if (restriction && !b.until)
            throw bad('until_required', 'Choose when the restriction ends.');
        if (b.until && !(restriction || b.action === 'ban' || b.action === 'suspend'))
            throw bad('until_not_allowed', 'This action has no end time.');
        if (b.until && new Date(b.until) <= new Date())
            throw bad('until_past', 'The end time must be in the future.');
        await this.db.tx(async (tx) => {
            const u = await tx.one('SELECT status, status_until, messaging_blocked_until, rooms_blocked_until, verified_at FROM users WHERE id = $1 FOR UPDATE', [id]);
            if (!u)
                throw notFound('User');
            if (u.status === 'deleted')
                throw conflict('deleted', 'This account was deleted.');
            const until = b.until ?? null;
            switch (b.action) {
                case 'suspend':
                case 'ban':
                    await tx.query('UPDATE users SET status = $2, status_until = $3, status_reason = $4 WHERE id = $1', [id, b.action === 'ban' ? 'banned' : 'suspended', until, b.reason]);
                    await tx.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'blocked by administrator' WHERE user_id = $1 AND revoked_at IS NULL`, [id]);
                    break;
                case 'lift':
                    await tx.query(`UPDATE users SET status = 'active', status_until = NULL, status_reason = NULL, messaging_blocked_until = NULL, rooms_blocked_until = NULL WHERE id = $1`, [id]);
                    break;
                case 'restrict_messaging':
                    await tx.query('UPDATE users SET messaging_blocked_until = $2 WHERE id = $1', [id, until]);
                    break;
                case 'restrict_rooms':
                    await tx.query('UPDATE users SET rooms_blocked_until = $2 WHERE id = $1', [id, until]);
                    break;
                case 'verify':
                    await tx.query('UPDATE users SET verified_at = coalesce(verified_at, now()) WHERE id = $1', [id]);
                    break;
                case 'unverify':
                    await tx.query('UPDATE users SET verified_at = NULL WHERE id = $1', [id]);
                    break;
                case 'warning':
                    await tx.query(`INSERT INTO notifications (user_id, kind, title, body) VALUES ($1, 'warning', 'Warning from Mehfil Live', $2)`, [id, b.reason]);
            }
            await tx.query('INSERT INTO moderation_actions (user_id, admin_id, action, reason, until) VALUES ($1,$2,$3,$4,$5)', [id, a.id, b.action, b.reason, until]);
            await audit(tx, a, `user.${b.action}`, { type: 'user', id }, { before: u, until }, b.reason);
        });
    }
};
__decorate([
    Get(),
    Perm('users.read'),
    __param(0, Admin()),
    __param(1, Query({ schema: search }))
], AdminUsersController.prototype, "list", null);
__decorate([
    Get(':id'),
    Perm('users.read'),
    __param(0, Admin()),
    __param(1, Param('id', { schema: uuid }))
], AdminUsersController.prototype, "detail", null);
__decorate([
    Get(':id/ledger'),
    Perm('wallets.read'),
    __param(0, Param('id', { schema: uuid })),
    __param(1, Query({ schema: ledgerQuery }))
], AdminUsersController.prototype, "ledger", null);
__decorate([
    Post(':id/moderation'),
    Perm('users.read', { confirm: true }),
    HttpCode(204),
    __param(0, Admin()),
    __param(1, Param('id', { schema: uuid })),
    __param(2, Body({ schema: moderation }))
], AdminUsersController.prototype, "moderate", null);
AdminUsersController = __decorate([
    ApiTags('Admin: users'),
    Controller('v1/admin/users'),
    __param(0, Inject(Db)),
    __param(1, Inject(Wallets))
], AdminUsersController);
export { AdminUsersController };
