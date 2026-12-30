var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Db } from './db.js';
import { AppError, forbidden, unauthenticated } from './errors.js';
import { Limiter } from './limiter.js';
import { sha256 } from './crypto.js';
import { Tokens } from '../auth/tokens.js';
const KEY = 'mehfil:access';
/** Every route must state who may call it. A route without one of these is refused. */
export const Public = () => SetMetadata(KEY, { kind: 'public' });
export const UserOnly = () => SetMetadata(KEY, { kind: 'user' });
/** confirm: also needs an authenticator code entered in the last 5 minutes. */
export const Perm = (permission, o = {}) => SetMetadata(KEY, { kind: 'admin', permission, confirm: !!o.confirm, beforeMfa: false });
/** Any fully signed-in administrator. */
export const AnyAdmin = () => SetMetadata(KEY, { kind: 'admin', permission: null, confirm: false, beforeMfa: false });
/** Password accepted, authenticator code not yet entered. */
export const AdminBeforeMfa = () => SetMetadata(KEY, { kind: 'admin', permission: null, confirm: false, beforeMfa: true });
export const accessOf = (reflector, handler) => reflector.get(KEY, handler);
export const Me = createParamDecorator((_, c) => c.switchToHttp().getRequest().user);
export const Admin = createParamDecorator((_, c) => c.switchToHttp().getRequest().admin);
export const ClientInfo = createParamDecorator((_, c) => {
    const r = c.switchToHttp().getRequest();
    return { ip: r.ip, userAgent: String(r.headers['user-agent'] ?? '').slice(0, 300) };
});
export const adminCookie = (production) => (production ? '__Host-mehfil_admin' : 'mehfil_admin');
export const ADMIN_IDLE_MINUTES = 30;
/** SQL: the account is blocked right now. Temporary blocks end by themselves. */
export const BLOCKED = `(u.status = 'deleted' OR (u.status IN ('suspended','banned') AND (u.status_until IS NULL OR u.status_until > now())))`;
let AccessGuard = class AccessGuard {
    reflector;
    db;
    tokens;
    limiter;
    constructor(reflector, db, tokens, limiter) {
        this.reflector = reflector;
        this.db = db;
        this.tokens = tokens;
        this.limiter = limiter;
    }
    async canActivate(c) {
        const access = accessOf(this.reflector, c.getHandler());
        const req = c.switchToHttp().getRequest();
        if (!access)
            throw forbidden('forbidden', 'This route has no access rule.');
        if (access.kind === 'public')
            return true;
        if (access.kind === 'user')
            req.user = await this.user(req);
        else
            req.admin = await this.admin(req, access);
        return true;
    }
    async user(req) {
        const [scheme, jwt] = (req.headers.authorization ?? '').split(' ');
        if (scheme !== 'Bearer' || !jwt)
            throw unauthenticated();
        const claims = await this.tokens.verify(jwt);
        await this.limiter.hit(`user:${claims.userId}`, 300, 60);
        const u = await this.db.one(`SELECT ${BLOCKED} AS blocked, u.status, u.last_seen_at IS NULL OR u.last_seen_at < now() - interval '1 minute' AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()`, [claims.sessionId, claims.userId]);
        if (!u)
            throw unauthenticated('Your session has ended. Please sign in again.');
        if (u.blocked)
            throw forbidden('account_blocked', 'This account is not active.');
        if (u.stale) {
            await this.db.query('UPDATE users SET last_seen_at = now() WHERE id = $1', [claims.userId]);
            await this.db.query(`INSERT INTO user_active_days VALUES ((now() AT TIME ZONE 'Asia/Karachi')::date, $1) ON CONFLICT DO NOTHING`, [claims.userId]);
        }
        return { id: claims.userId, sessionId: claims.sessionId, ip: req.ip };
    }
    async admin(req, access) {
        // The cookie is SameSite=Strict; a custom header additionally forces a CORS preflight, which is never granted.
        if (req.method !== 'GET' && !req.headers['x-mehfil-admin'])
            throw forbidden('forbidden', 'Missing request header.');
        const raw = req.cookies['__Host-mehfil_admin'] ?? req.cookies.mehfil_admin;
        if (!raw)
            throw unauthenticated();
        const a = await this.db.one(`UPDATE admin_sessions s SET last_used_at = now() FROM admin_accounts a
       WHERE s.token_hash = $1 AND a.id = s.admin_id AND a.status = 'active' AND s.revoked_at IS NULL AND s.expires_at > now()
         AND s.last_used_at > now() - make_interval(mins => $2)
       RETURNING a.id, a.email, a.name, a.mfa_enabled_at, s.id AS session_id, s.mfa_passed_at,
         s.confirmed_at > now() - interval '5 minutes' AS confirmed,
         ARRAY(SELECT role_key FROM admin_account_roles r WHERE r.admin_id = a.id ORDER BY 1) AS roles,
         ARRAY(SELECT DISTINCT p.permission_key FROM admin_account_roles r JOIN admin_role_permissions p USING (role_key) WHERE r.admin_id = a.id ORDER BY 1) AS permissions`, [sha256(raw), ADMIN_IDLE_MINUTES]);
        if (!a)
            throw unauthenticated('Your session has ended. Please sign in again.');
        if (!a.mfa_passed_at && !access.beforeMfa)
            throw new AppError(401, 'mfa_required', 'Enter your authenticator code.');
        if (access.permission && !a.permissions.includes(access.permission))
            throw forbidden('forbidden', 'Your role does not allow this.');
        if (access.confirm && !a.confirmed)
            throw forbidden('confirmation_required', 'Confirm with your authenticator code.');
        return {
            id: a.id, email: a.email, name: a.name, sessionId: a.session_id, mfa: !!a.mfa_passed_at, mfaEnabled: !!a.mfa_enabled_at, roles: a.roles, permissions: a.permissions,
            ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
        };
    }
};
AccessGuard = __decorate([
    Injectable(),
    __param(0, Inject(Reflector)),
    __param(1, Inject(Db)),
    __param(2, Inject(Tokens)),
    __param(3, Inject(Limiter))
], AccessGuard);
export { AccessGuard };
