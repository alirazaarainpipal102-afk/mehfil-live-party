import { Inject, Injectable, SetMetadata, createParamDecorator, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { Db } from './db.js';
import { AppError, forbidden, unauthenticated } from './errors.js';
import { Limiter } from './limiter.js';
import { sha256 } from './crypto.js';
import { Tokens } from '../auth/tokens.js';

type Access =
  | { kind: 'public' }
  | { kind: 'user' }
  | { kind: 'admin'; permission: string | string[] | null; confirm: boolean; beforeMfa: boolean };

const KEY = 'mehfil:access';
/** Every route must state who may call it. A route without one of these is refused. */
export const Public = () => SetMetadata(KEY, { kind: 'public' } satisfies Access);
export const UserOnly = () => SetMetadata(KEY, { kind: 'user' } satisfies Access);
/** A list means any one of them. confirm: also needs an authenticator code entered in the last 5 minutes. */
export const Perm = (permission: string | string[], o: { confirm?: boolean } = {}) =>
  SetMetadata(KEY, { kind: 'admin', permission, confirm: !!o.confirm, beforeMfa: false } satisfies Access);
/** Any fully signed-in administrator. */
export const AnyAdmin = () => SetMetadata(KEY, { kind: 'admin', permission: null, confirm: false, beforeMfa: false } satisfies Access);
/** Password accepted, authenticator code not yet entered. */
export const AdminBeforeMfa = () => SetMetadata(KEY, { kind: 'admin', permission: null, confirm: false, beforeMfa: true } satisfies Access);
export const accessOf = (reflector: Reflector, handler: Function) => reflector.get<Access | undefined>(KEY, handler);

export interface UserCtx { id: string; sessionId: string; ip: string }
export interface AdminCtx { id: string; email: string; name: string; sessionId: string; mfa: boolean; mfaEnabled: boolean; roles: string[]; permissions: string[]; ip: string; userAgent: string }
type Req = FastifyRequest & { user?: UserCtx; admin?: AdminCtx; cookies: Record<string, string | undefined> };

export const Me = createParamDecorator((_: unknown, c: ExecutionContext) => c.switchToHttp().getRequest<Req>().user!);
export const Admin = createParamDecorator((_: unknown, c: ExecutionContext) => c.switchToHttp().getRequest<Req>().admin!);
export interface Client { ip: string; userAgent: string }
export const ClientInfo = createParamDecorator((_: unknown, c: ExecutionContext): Client => {
  const r = c.switchToHttp().getRequest<Req>();
  return { ip: r.ip, userAgent: String(r.headers['user-agent'] ?? '').slice(0, 300) };
});

export const adminCookie = (production: boolean) => (production ? '__Host-mehfil_admin' : 'mehfil_admin');
export const ADMIN_IDLE_MINUTES = 30;
/** SQL: the account is blocked right now. Temporary blocks end by themselves. */
export const BLOCKED = `(u.status = 'deleted' OR (u.status IN ('suspended','banned') AND (u.status_until IS NULL OR u.status_until > now())))`;

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Db) private readonly db: Db,
    @Inject(Tokens) private readonly tokens: Tokens,
    @Inject(Limiter) private readonly limiter: Limiter,
  ) {}

  async canActivate(c: ExecutionContext) {
    const access = accessOf(this.reflector, c.getHandler());
    const req = c.switchToHttp().getRequest<Req>();
    if (!access) throw forbidden('forbidden', 'This route has no access rule.');
    if (access.kind === 'public') return true;
    if (access.kind === 'user') req.user = await this.user(req);
    else req.admin = await this.admin(req, access);
    return true;
  }

  private async user(req: Req): Promise<UserCtx> {
    const [scheme, jwt] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !jwt) throw unauthenticated();
    const claims = await this.tokens.verify(jwt);
    await this.limiter.hit(`user:${claims.userId}`, 300, 60);
    const u = await this.db.one(
      `SELECT ${BLOCKED} AS blocked, u.status, u.last_seen_at IS NULL OR u.last_seen_at < now() - interval '1 minute' AS stale
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()`, [claims.sessionId, claims.userId]);
    if (!u) throw unauthenticated('Your session has ended. Please sign in again.');
    if (u.blocked) throw forbidden('account_blocked', 'This account is not active.');
    if (u.stale) {
      await this.db.query('UPDATE users SET last_seen_at = now() WHERE id = $1', [claims.userId]);
      await this.db.query(`INSERT INTO user_active_days VALUES ((now() AT TIME ZONE 'Asia/Karachi')::date, $1) ON CONFLICT DO NOTHING`, [claims.userId]);
    }
    return { id: claims.userId, sessionId: claims.sessionId, ip: req.ip };
  }

  private async admin(req: Req, access: Extract<Access, { kind: 'admin' }>): Promise<AdminCtx> {
    // The cookie is SameSite=Strict; a custom header additionally forces a CORS preflight, which is never granted.
    if (req.method !== 'GET' && !req.headers['x-mehfil-admin']) throw forbidden('forbidden', 'Missing request header.');
    const raw = req.cookies['__Host-mehfil_admin'] ?? req.cookies.mehfil_admin;
    if (!raw) throw unauthenticated();
    const a = await this.db.one(
      `UPDATE admin_sessions s SET last_used_at = now() FROM admin_accounts a
       WHERE s.token_hash = $1 AND a.id = s.admin_id AND a.status = 'active' AND s.revoked_at IS NULL AND s.expires_at > now()
         AND s.last_used_at > now() - make_interval(mins => $2)
       RETURNING a.id, a.email, a.name, a.mfa_enabled_at, s.id AS session_id, s.mfa_passed_at,
         s.confirmed_at > now() - interval '5 minutes' AS confirmed,
         ARRAY(SELECT role_key FROM admin_account_roles r WHERE r.admin_id = a.id ORDER BY 1) AS roles,
         ARRAY(SELECT DISTINCT p.permission_key FROM admin_account_roles r JOIN admin_role_permissions p USING (role_key) WHERE r.admin_id = a.id ORDER BY 1) AS permissions`,
      [sha256(raw), ADMIN_IDLE_MINUTES]);
    if (!a) throw unauthenticated('Your session has ended. Please sign in again.');
    if (!a.mfa_passed_at && !access.beforeMfa) throw new AppError(401, 'mfa_required', 'Enter your authenticator code.');
    if (access.permission && ![access.permission].flat().some((p) => a.permissions.includes(p))) throw forbidden('forbidden', 'Your role does not allow this.');
    if (access.confirm && !a.confirmed) throw forbidden('confirmation_required', 'Confirm with your authenticator code.');
    return {
      id: a.id, email: a.email, name: a.name, sessionId: a.session_id, mfa: !!a.mfa_passed_at, mfaEnabled: !!a.mfa_enabled_at, roles: a.roles, permissions: a.permissions,
      ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
    };
  }
}
