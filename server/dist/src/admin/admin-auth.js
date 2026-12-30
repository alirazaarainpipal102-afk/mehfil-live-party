var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, AdminBeforeMfa, AnyAdmin, ClientInfo, Public, adminCookie } from '../common/access.js';
import { CONFIG } from '../common/config.js';
import { checkTotp, decrypt, encrypt, hashPassword, newTotpSecret, sha256, token, verifyPassword } from '../common/crypto.js';
import { Db } from '../common/db.js';
import { bad, conflict, notFound, unauthenticated } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { audit } from './audit.js';
const SESSION_HOURS = 12;
let AdminAuthService = class AdminAuthService {
    db;
    config;
    limiter;
    constructor(db, config, limiter) {
        this.db = db;
        this.config = config;
        this.limiter = limiter;
    }
    event(adminId, email, outcome, c) {
        return this.db.query(`INSERT INTO admin_login_events (admin_id, email, outcome, ip, user_agent, new_device)
       VALUES ($1,$2,$3,$4,$5, $1::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM admin_login_events WHERE admin_id = $1 AND outcome = 'signed_in' AND ip = $4 AND user_agent = $5))`, [adminId, email, outcome, c.ip, c.userAgent]);
    }
    async login(email, password, c) {
        await this.limiter.hit(`admin:ip:${c.ip}`, 30, 900);
        const a = await this.db.one(`SELECT id, password_hash, status, locked_until > now() AS locked FROM admin_accounts WHERE email = $1`, [email]);
        const ok = await verifyPassword(password, a?.password_hash);
        // The same answer for every failure: it must not reveal which addresses are administrators.
        const refuse = async (outcome) => { await this.event(a?.id ?? null, email, outcome, c); return unauthenticated('Wrong email or password, or the account is locked.'); };
        if (!a)
            throw await refuse('unknown_email');
        if (a.locked)
            throw await refuse('locked');
        if (!ok) {
            await this.countFailure(a.id);
            throw await refuse('wrong_password');
        }
        if (a.status !== 'active')
            throw await refuse('not_active');
        const raw = token();
        await this.db.query(`INSERT INTO admin_sessions (admin_id, token_hash, ip, user_agent, expires_at) VALUES ($1,$2,$3,$4, now() + interval '10 minutes')`, [a.id, sha256(raw), c.ip, c.userAgent]);
        return raw;
    }
    /** Five wrong passwords or codes lock the account for 15 minutes. */
    countFailure(adminId) {
        return this.db.query(`UPDATE admin_accounts SET failed_logins = CASE WHEN failed_logins >= 4 THEN 0 ELSE failed_logins + 1 END,
         locked_until = CASE WHEN failed_logins >= 4 THEN now() + interval '15 minutes' ELSE locked_until END WHERE id = $1`, [adminId]);
    }
    async beginEnrolment(a) {
        if (a.mfaEnabled)
            throw conflict('mfa_enabled', 'Two-step verification is already on.');
        const secret = newTotpSecret();
        await this.db.query('UPDATE admin_accounts SET mfa_secret = $2 WHERE id = $1 AND mfa_enabled_at IS NULL', [a.id, encrypt(secret, this.config.MFA_ENCRYPTION_KEY)]);
        return { secret, uri: `otpauth://totp/${encodeURIComponent(`Mehfil Live:${a.email}`)}?secret=${secret}&issuer=${encodeURIComponent('Mehfil Live')}` };
    }
    /** Checks an authenticator or recovery code. Each code works once. */
    async useCode(a, code, allowRecovery) {
        await this.limiter.hit(`admin:code:${a.id}`, 10, 300);
        const row = (await this.db.one('SELECT mfa_secret, mfa_last_step, locked_until > now() AS locked FROM admin_accounts WHERE id = $1', [a.id]));
        if (row.locked)
            throw unauthenticated('The account is locked for a short time.');
        if (/^\d{6}$/.test(code)) {
            if (!row.mfa_secret)
                throw bad('mfa_not_started', 'Set up your authenticator first.');
            const step = checkTotp(decrypt(row.mfa_secret, this.config.MFA_ENCRYPTION_KEY), code, row.mfa_last_step);
            if (step && await this.db.one('UPDATE admin_accounts SET mfa_last_step = $2 WHERE id = $1 AND mfa_last_step < $2 RETURNING id', [a.id, step]))
                return;
        }
        else if (allowRecovery && await this.db.one('UPDATE admin_recovery_codes SET used_at = now() WHERE admin_id = $1 AND code_hash = $2 AND used_at IS NULL RETURNING admin_id', [a.id, sha256(code.toLowerCase())]))
            return;
        await this.countFailure(a.id);
        await this.event(a.id, a.email, 'wrong_code', a);
        throw bad('wrong_code', 'The code is wrong or was already used.');
    }
    async passMfa(a, code) {
        if (a.mfa)
            throw conflict('already_verified', 'Already verified.');
        await this.useCode(a, code, a.mfaEnabled);
        const raw = token();
        const recoveryCodes = await this.db.tx(async (tx) => {
            // A new token after the second step, so one seen before it is useless.
            await tx.query(`UPDATE admin_sessions SET token_hash = $2, mfa_passed_at = now(), confirmed_at = now(), expires_at = now() + make_interval(hours => $3) WHERE id = $1`, [a.sessionId, sha256(raw), SESSION_HOURS]);
            const first = await tx.one('UPDATE admin_accounts SET failed_logins = 0, mfa_enabled_at = coalesce(mfa_enabled_at, now()) WHERE id = $1 RETURNING mfa_enabled_at = now() AS first', [a.id]);
            if (!first?.first)
                return undefined;
            await audit(tx, a, 'admin.mfa_enabled', { type: 'admin', id: a.id });
            return this.newRecoveryCodes(tx, a.id);
        });
        await this.event(a.id, a.email, 'signed_in', a);
        return { raw, recoveryCodes };
    }
    async newRecoveryCodes(tx, adminId) {
        const codes = Array.from({ length: 10 }, () => token(9).toLowerCase().replace(/[^a-z0-9]/g, 'x').replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3'));
        await tx.query('DELETE FROM admin_recovery_codes WHERE admin_id = $1', [adminId]);
        await tx.query('INSERT INTO admin_recovery_codes (admin_id, code_hash) SELECT $1, unnest($2::text[])', [adminId, codes.map(sha256)]);
        return codes;
    }
    async confirm(a, code) {
        await this.useCode(a, code, false);
        await this.db.query('UPDATE admin_sessions SET confirmed_at = now() WHERE id = $1', [a.sessionId]);
    }
    async endSession(adminId, sessionId) {
        const s = await this.db.one('UPDATE admin_sessions SET revoked_at = coalesce(revoked_at, now()) WHERE id = $1 AND admin_id = $2 RETURNING id', [sessionId, adminId]);
        if (!s)
            throw notFound('Session');
    }
    /** Creates the one-time link used for a first password and for recovery. It is shown once and expires. */
    async setupLink(tx, adminId, o) {
        const raw = token();
        await tx.query('UPDATE admin_setup_tokens SET used_at = now() WHERE admin_id = $1 AND used_at IS NULL', [adminId]);
        await tx.query(`INSERT INTO admin_setup_tokens (token_hash, admin_id, reset_mfa, created_by, expires_at) VALUES ($1,$2,$3,$4, now() + interval '1 hour')`, [sha256(raw), adminId, o.resetMfa, o.createdBy ?? null]);
        // After "#", so it never reaches server or proxy logs.
        return `${this.config.ADMIN_PANEL_URL.replace(/\/$/, '')}/setup#${raw}`;
    }
    async setPassword(rawToken, password, c) {
        await this.limiter.hit(`admin:setup:${c.ip}`, 20, 900);
        const hash = await hashPassword(password);
        await this.db.tx(async (tx) => {
            const t = await tx.one('UPDATE admin_setup_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING admin_id, reset_mfa', [sha256(rawToken)]);
            if (!t)
                throw bad('link_expired', 'This link was used or has expired. Ask for a new one.');
            const ok = await tx.one(`UPDATE admin_accounts SET password_hash = $2, status = 'active', failed_logins = 0, locked_until = NULL,
           mfa_secret = CASE WHEN $3 THEN NULL ELSE mfa_secret END, mfa_enabled_at = CASE WHEN $3 THEN NULL ELSE mfa_enabled_at END
         WHERE id = $1 AND status <> 'suspended' RETURNING id`, [t.admin_id, hash, t.reset_mfa]);
            if (!ok)
                throw bad('link_expired', 'This link was used or has expired. Ask for a new one.');
            await tx.query('UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL', [t.admin_id]);
            await audit(tx, { id: t.admin_id, ip: c.ip }, 'admin.password_set', { type: 'admin', id: t.admin_id }, { mfaReset: t.reset_mfa });
        });
    }
};
AdminAuthService = __decorate([
    Injectable(),
    __param(0, Inject(Db)),
    __param(1, Inject(CONFIG)),
    __param(2, Inject(Limiter))
], AdminAuthService);
export { AdminAuthService };
const loginBody = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });
const codeBody = z.object({ code: z.string().trim().min(6).max(20) });
const setupBody = z.object({ token: z.string().min(20).max(100), password: z.string().min(12, 'use at least 12 characters').max(200) });
const uuid = z.uuid();
let AdminAuthController = class AdminAuthController {
    auth;
    db;
    config;
    constructor(auth, db, config) {
        this.auth = auth;
        this.db = db;
        this.config = config;
    }
    cookie(reply, raw) {
        const production = this.config.NODE_ENV === 'production';
        const o = { path: '/', httpOnly: true, sameSite: 'strict', secure: production };
        if (raw)
            reply.setCookie(adminCookie(production), raw, o);
        else
            reply.clearCookie(adminCookie(production), o);
    }
    async login(b, c, reply) {
        this.cookie(reply, await this.auth.login(b.email, b.password, c));
        return { next: 'mfa' };
    }
    /** Sets the first password, or a new one after a reset, using a one-time link. */
    setup(b, c) { return this.auth.setPassword(b.token, b.password, c); }
    me(a) {
        // Before the second step, only what the sign-in screen needs.
        return a.mfa ? { id: a.id, email: a.email, name: a.name, mfa: true, mfaEnabled: true, roles: a.roles, permissions: a.permissions } : { email: a.email, mfa: false, mfaEnabled: a.mfaEnabled };
    }
    enrol(a) { return this.auth.beginEnrolment(a); }
    /** Second step of sign-in. The first time, it also returns ten recovery codes, once. */
    async verify(a, b, reply) {
        const r = await this.auth.passMfa(a, b.code);
        this.cookie(reply, r.raw);
        return { recoveryCodes: r.recoveryCodes ?? null };
    }
    /** Re-enter a code before a sensitive action. Valid for five minutes. */
    confirm(a, b) { return this.auth.confirm(a, b.code); }
    async logout(a, reply) {
        await this.auth.endSession(a.id, a.sessionId);
        this.cookie(reply, null);
    }
    sessions(a) {
        return this.db.query(`SELECT id, host(ip) AS ip, user_agent AS "userAgent", created_at AS "createdAt", last_used_at AS "lastUsedAt", id = $2 AS current FROM admin_sessions
       WHERE admin_id = $1 AND revoked_at IS NULL AND expires_at > now() AND last_used_at > now() - interval '30 minutes' ORDER BY last_used_at DESC`, [a.id, a.sessionId]);
    }
    end(a, id) { return this.auth.endSession(a.id, id); }
};
__decorate([
    Post('login'),
    Public(),
    HttpCode(200),
    __param(0, Body({ schema: loginBody })),
    __param(1, ClientInfo()),
    __param(2, Res({ passthrough: true }))
], AdminAuthController.prototype, "login", null);
__decorate([
    Post('setup'),
    Public(),
    HttpCode(204),
    __param(0, Body({ schema: setupBody })),
    __param(1, ClientInfo())
], AdminAuthController.prototype, "setup", null);
__decorate([
    Get('me'),
    AdminBeforeMfa(),
    __param(0, Admin())
], AdminAuthController.prototype, "me", null);
__decorate([
    Post('mfa/enrol'),
    AdminBeforeMfa(),
    HttpCode(200),
    __param(0, Admin())
], AdminAuthController.prototype, "enrol", null);
__decorate([
    Post('mfa/verify'),
    AdminBeforeMfa(),
    HttpCode(200),
    __param(0, Admin()),
    __param(1, Body({ schema: codeBody })),
    __param(2, Res({ passthrough: true }))
], AdminAuthController.prototype, "verify", null);
__decorate([
    Post('confirm'),
    AnyAdmin(),
    HttpCode(204),
    __param(0, Admin()),
    __param(1, Body({ schema: codeBody }))
], AdminAuthController.prototype, "confirm", null);
__decorate([
    Post('logout'),
    AdminBeforeMfa(),
    HttpCode(204),
    __param(0, Admin()),
    __param(1, Res({ passthrough: true }))
], AdminAuthController.prototype, "logout", null);
__decorate([
    Get('sessions'),
    AnyAdmin(),
    __param(0, Admin())
], AdminAuthController.prototype, "sessions", null);
__decorate([
    Delete('sessions/:id'),
    AnyAdmin(),
    HttpCode(204),
    __param(0, Admin()),
    __param(1, Param('id', { schema: uuid }))
], AdminAuthController.prototype, "end", null);
AdminAuthController = __decorate([
    ApiTags('Admin: sign-in'),
    Controller('v1/admin/auth'),
    __param(0, Inject(AdminAuthService)),
    __param(1, Inject(Db)),
    __param(2, Inject(CONFIG))
], AdminAuthController);
export { AdminAuthController };
