import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { AdminAuthService } from './admin-auth.js';
import { audit } from './audit.js';

const uuid = z.uuid();
const reason = z.string().trim().min(5).max(500);
const createBody = z.object({ email: z.email().max(200), name: z.string().trim().min(2).max(80), roles: z.array(z.string()).min(1).max(11) });
const rolesBody = z.object({ roles: z.array(z.string()).min(1).max(11), reason });
const statusBody = z.object({ status: z.enum(['active', 'suspended']), reason });
const resetBody = z.object({ resetMfa: z.boolean(), reason });
const page = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) });
const auditQuery = page.extend({ action: z.string().max(60).optional(), targetId: z.string().max(100).optional(), adminId: z.uuid().optional() });

@ApiTags('Admin: administrators')
@Controller('v1/admin')
export class AdminsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(AdminAuthService) private readonly auth: AdminAuthService) {}

  @Get('roles') @Perm('admins.manage')
  roles() {
    return this.db.query(`SELECT key, name, description, ARRAY(SELECT permission_key FROM admin_role_permissions p WHERE p.role_key = r.key ORDER BY 1) AS permissions FROM admin_roles r ORDER BY key <> 'super_admin', name`);
  }
  @Get('admins') @Perm('admins.manage')
  list() {
    return this.db.query(
      `SELECT a.id, a.email, a.name, a.status, a.mfa_enabled_at IS NOT NULL AS "mfaEnabled", a.created_at AS "createdAt",
         ARRAY(SELECT role_key FROM admin_account_roles r WHERE r.admin_id = a.id ORDER BY 1) AS roles,
         (SELECT max(at) FROM admin_login_events e WHERE e.admin_id = a.id AND outcome = 'signed_in') AS "lastSignIn"
       FROM admin_accounts a ORDER BY a.created_at`);
  }

  private async setRoles(tx: Sql, adminId: string, roles: string[], by: string) {
    const known = await tx.query('SELECT key FROM admin_roles WHERE key = ANY($1)', [roles]);
    if (known.length !== new Set(roles).size) throw bad('unknown_role', 'Unknown role.');
    await tx.query('DELETE FROM admin_account_roles WHERE admin_id = $1', [adminId]);
    await tx.query('INSERT INTO admin_account_roles (admin_id, role_key, granted_by) SELECT $1, key, $3 FROM admin_roles WHERE key = ANY($2)', [adminId, roles, by]);
  }
  /** Nobody edits their own access, which also means the last Super Admin cannot be removed. */
  private async target(tx: Sql, me: AdminCtx, id: string) {
    if (id === me.id) throw forbidden('own_account', 'Another Super Admin must do this for your account.');
    const a = await tx.one('SELECT id, email, status, ARRAY(SELECT role_key FROM admin_account_roles WHERE admin_id = admin_accounts.id) AS roles FROM admin_accounts WHERE id = $1 FOR UPDATE', [id]);
    if (!a) throw notFound('Administrator');
    return a;
  }

  /** Returns a one-time link for the new administrator to choose a password. Valid for one hour. */
  @Post('admins') @Perm('admins.manage', { confirm: true })
  async create(@Admin() me: AdminCtx, @Body({ schema: createBody }) b: z.output<typeof createBody>) {
    try {
      return await this.db.tx(async (tx) => {
        const a = (await tx.one('INSERT INTO admin_accounts (email, name, created_by) VALUES ($1,$2,$3) RETURNING id', [b.email, b.name, me.id]))!;
        await this.setRoles(tx, a.id, b.roles, me.id);
        await audit(tx, me, 'admin.create', { type: 'admin', id: a.id }, { email: b.email, roles: b.roles });
        return { id: a.id as string, setupLink: await this.auth.setupLink(tx, a.id, { createdBy: me.id, resetMfa: false }) };
      });
    } catch (e) {
      if (isDuplicate(e, 'admin_accounts_email_key')) throw conflict('email_taken', 'An administrator with this email exists.');
      throw e;
    }
  }
  @Put('admins/:id/roles') @Perm('admins.manage', { confirm: true }) @HttpCode(204)
  async changeRoles(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: rolesBody }) b: z.output<typeof rolesBody>) {
    await this.db.tx(async (tx) => {
      const a = await this.target(tx, me, id);
      await this.setRoles(tx, id, b.roles, me.id);
      await audit(tx, me, 'admin.roles', { type: 'admin', id }, { from: a.roles, to: b.roles }, b.reason);
    });
  }
  @Put('admins/:id/status') @Perm('admins.manage', { confirm: true }) @HttpCode(204)
  async changeStatus(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: statusBody }) b: z.output<typeof statusBody>) {
    await this.db.tx(async (tx) => {
      const a = await this.target(tx, me, id);
      // Someone who never set a password goes back to "invited".
      await tx.query(`UPDATE admin_accounts SET status = CASE WHEN $2 = 'active' AND password_hash IS NULL THEN 'invited' ELSE $2 END WHERE id = $1`, [id, b.status]);
      if (b.status === 'suspended') await tx.query('UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL', [id]);
      await audit(tx, me, 'admin.status', { type: 'admin', id }, { from: a.status, to: b.status }, b.reason);
    });
  }
  /** Password recovery: a new one-time link, optionally clearing a lost authenticator. */
  @Post('admins/:id/reset') @Perm('admins.manage', { confirm: true }) @HttpCode(200)
  reset(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: resetBody }) b: z.output<typeof resetBody>) {
    return this.db.tx(async (tx) => {
      const a = await this.target(tx, me, id);
      if (a.status === 'suspended') throw conflict('suspended', 'Reactivate this account first.');
      await audit(tx, me, 'admin.reset', { type: 'admin', id }, { resetMfa: b.resetMfa }, b.reason);
      return { setupLink: await this.auth.setupLink(tx, id, { createdBy: me.id, resetMfa: b.resetMfa }) };
    });
  }

  @Get('login-events') @Perm('audit.read')
  logins(@Query({ schema: page }) q: z.output<typeof page>) {
    return this.db.query(
      `SELECT id, email, outcome, host(ip) AS ip, user_agent AS "userAgent", new_device AS "newDevice", at FROM admin_login_events
       WHERE $1::bigint IS NULL OR id < $1 ORDER BY id DESC LIMIT $2`, [q.before ?? null, q.limit]);
  }
  @Get('audit') @Perm('audit.read')
  audit(@Query({ schema: auditQuery }) q: z.output<typeof auditQuery>) {
    return this.db.query(
      `SELECT l.id, l.action, l.target_type AS "targetType", l.target_id AS "targetId", l.reason, l.detail, host(l.ip) AS ip, l.at, a.name AS "adminName", a.email AS "adminEmail"
       FROM audit_logs l LEFT JOIN admin_accounts a ON a.id = l.admin_id
       WHERE ($1::bigint IS NULL OR l.id < $1) AND ($3::text IS NULL OR l.action LIKE $3 || '%') AND ($4::text IS NULL OR l.target_id = $4) AND ($5::uuid IS NULL OR l.admin_id = $5)
       ORDER BY l.id DESC LIMIT $2`, [q.before ?? null, q.limit, q.action ?? null, q.targetId ?? null, q.adminId ?? null]);
  }
}
