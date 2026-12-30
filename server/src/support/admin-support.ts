import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { audit } from '../admin/audit.js';
import { assignment, requireStaff, staffWith } from '../admin/staff.js';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { once } from '../ledger/ledger.js';
import { notify } from '../notifications/notify.js';
import { findReference } from './references.js';
import { CATEGORIES, IMAGES } from './support.js';

const STATUS = ['open', 'in_progress', 'waiting_for_user', 'resolved', 'closed'] as const;
const ANY = ['support.manage', 'support.escalated'];
const uuid = z.uuid();
const list = z.object({
  /** Ticket number, user ID number, username or transaction reference. */
  q: z.string().trim().max(100).default(''), status: z.enum([...STATUS, 'active']).optional(), category: z.enum(CATEGORIES).optional(),
  assigned: z.enum(['me', 'nobody']).optional(), escalated: z.enum(['true']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const replyBody = z.object({
  message: z.string().trim().min(1).max(4000),
  /** An internal note is seen by staff only. */
  internal: z.boolean().default(false),
  status: z.enum(['in_progress', 'waiting_for_user', 'resolved']).optional(),
  requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
});
const statusBody = z.object({ status: z.enum(STATUS) });
const escalateBody = z.object({ escalated: z.boolean(), reason: z.string().trim().min(5).max(500) });

@ApiTags('Admin: support')
@Controller('v1/admin/support')
export class AdminSupportController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Finance staff without the support role see escalated tickets only. */
  private all(a: AdminCtx) { return a.permissions.includes('support.manage'); }
  private async lock(tx: Sql, a: AdminCtx, id: string) {
    const t = await tx.one('SELECT id, number, user_id, status, escalated, assigned_to FROM support_tickets WHERE id = $1 AND ($2 OR escalated) FOR UPDATE', [id, this.all(a)]);
    if (!t) throw notFound('Ticket');
    return t;
  }

  @Get('staff') @Perm('support.manage')
  staff() { return staffWith(this.db, 'support.manage'); }

  @Get('tickets') @Perm(ANY)
  async list(@Admin() a: AdminCtx, @Query({ schema: list }) s: z.output<typeof list>) {
    const where = `($1 OR t.escalated) AND ($2 = '' OR t.number::text = $2 OR u.public_id::text = $2 OR u.username = $2 OR t.transaction_reference = $2)
      AND ($3::text IS NULL OR t.status = $3 OR ($3 = 'active' AND t.status IN ('open','in_progress','waiting_for_user'))) AND ($4::text IS NULL OR t.category = $4)
      AND ($5::text IS NULL OR ($5 = 'me' AND t.assigned_to = $6) OR ($5 = 'nobody' AND t.assigned_to IS NULL)) AND (NOT $7 OR t.escalated)`;
    const args = [this.all(a), s.q.replace(/^#/, ''), s.status ?? null, s.category ?? null, s.assigned ?? null, a.id, !!s.escalated];
    const from = 'FROM support_tickets t JOIN users u ON u.id = t.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN admin_accounts x ON x.id = t.assigned_to';
    const [tickets, total] = await Promise.all([
      this.db.query(
        `SELECT t.id, t.number, t.subject, t.category, t.status, t.escalated, t.created_at AS "createdAt", t.updated_at AS "updatedAt", x.name AS "assignedTo",
           u.public_id AS "userPublicId", p.display_name AS "userName" ${from} WHERE ${where} ORDER BY t.updated_at DESC, t.id LIMIT $8 OFFSET $9`, [...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n ${from} WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, tickets };
  }

  @Get('tickets/:id') @Perm(ANY)
  async one(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    const t = await this.db.one(
      `SELECT t.id, t.number, t.subject, t.category, t.status, t.escalated, t.transaction_reference AS "transactionReference", t.created_at AS "createdAt", t.updated_at AS "updatedAt",
         t.assigned_to AS "assignedToId", x.name AS "assignedTo", t.user_id AS "userId", u.public_id AS "userPublicId", u.username, p.display_name AS "userName", p.language AS "userLanguage", u.status AS "userStatus",
         (SELECT count(*)::int FROM support_tickets o WHERE o.user_id = t.user_id) AS "userTickets"
       FROM support_tickets t JOIN users u ON u.id = t.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN admin_accounts x ON x.id = t.assigned_to WHERE t.id = $1 AND ($2 OR t.escalated)`, [id, this.all(a)]);
    if (!t) throw notFound('Ticket');
    const [messages, history, transaction] = await Promise.all([
      this.db.query(
        `SELECT m.id, m.body, m.internal, m.created_at AS "createdAt", x.name AS "adminName", ${IMAGES} AS "attachmentIds"
         FROM support_messages m LEFT JOIN admin_accounts x ON x.id = m.admin_id WHERE m.ticket_id = $1 ORDER BY m.id`, [id]),
      this.db.query(`SELECT l.id, l.action, l.detail, l.reason, l.at, x.name AS "adminName" FROM audit_logs l LEFT JOIN admin_accounts x ON x.id = l.admin_id WHERE l.target_type = 'ticket' AND l.target_id = $1 ORDER BY l.id DESC LIMIT 100`, [id]),
      findReference(this.db, a, t.userId, t.transactionReference),
    ]);
    return { ...t, messages, history, transaction };
  }

  /** A reply goes to the person and waits for them; the first reply also takes the ticket. */
  @Post('tickets/:id/messages') @Perm(ANY)
  reply(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: replyBody }) b: z.output<typeof replyBody>) {
    return this.db.tx((tx) => once(tx, `admin:${a.id}`, b.requestId, 'support_reply', async () => {
      const t = await this.lock(tx, a, id);
      if (!b.internal && t.status === 'closed') throw conflict('ticket_closed', 'Reopen the ticket before you reply.');
      const m = (await tx.one('INSERT INTO support_messages (ticket_id, admin_id, body, internal) VALUES ($1,$2,$3,$4) RETURNING id', [id, a.id, b.message, b.internal]))!;
      if (!b.internal) {
        const status = b.status ?? 'waiting_for_user';
        await tx.query(`UPDATE support_tickets SET status = $2, resolved_at = CASE WHEN $2 = 'resolved' THEN now() END, assigned_to = coalesce(assigned_to, $3) WHERE id = $1`, [id, status, this.all(a) ? a.id : null]);
        const body = b.message.length > 200 ? `${b.message.slice(0, 199)}…` : b.message;
        await notify(tx, t.user_id, 'support', { en: { title: `Reply to your ticket #${t.number}`, body }, ur: { title: `آپ کے ٹکٹ #${t.number} کا جواب`, body } }, { ticketId: id });
        await audit(tx, a, 'support.reply', { type: 'ticket', id }, { messageId: m.id, from: t.status, to: status });
      } else await audit(tx, a, 'support.note', { type: 'ticket', id }, { messageId: m.id });
      return { id: m.id as number };
    }));
  }

  @Put('tickets/:id/assignee') @Perm('support.manage') @HttpCode(204)
  async assign(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: assignment }) b: z.output<typeof assignment>) {
    await this.db.tx(async (tx) => {
      const t = await this.lock(tx, a, id);
      const to = b.adminId ? await requireStaff(tx, 'support.manage', b.adminId) : null;
      await tx.query(`UPDATE support_tickets SET assigned_to = $2, status = CASE WHEN status = 'open' AND $2::uuid IS NOT NULL THEN 'in_progress' ELSE status END WHERE id = $1`, [id, b.adminId]);
      await audit(tx, a, 'support.assign', { type: 'ticket', id }, { from: t.assigned_to, to: b.adminId, name: to?.name ?? null });
    });
  }

  @Put('tickets/:id/status') @Perm(ANY) @HttpCode(204)
  async status(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: statusBody }) b: z.output<typeof statusBody>) {
    await this.db.tx(async (tx) => {
      const t = await this.lock(tx, a, id);
      if (t.status === b.status) return;
      await tx.query(`UPDATE support_tickets SET status = $2, resolved_at = CASE WHEN $2 = 'resolved' THEN now() END WHERE id = $1`, [id, b.status]);
      await audit(tx, a, 'support.status', { type: 'ticket', id }, { from: t.status, to: b.status });
    });
  }

  /** Hands a financial dispute to the finance team, or takes it back. The reason is kept as an internal note. */
  @Put('tickets/:id/escalation') @Perm(ANY) @HttpCode(204)
  async escalate(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: escalateBody }) b: z.output<typeof escalateBody>) {
    await this.db.tx(async (tx) => {
      const t = await this.lock(tx, a, id);
      if (t.escalated === b.escalated) return;
      await tx.query('UPDATE support_tickets SET escalated = $2 WHERE id = $1', [id, b.escalated]);
      await tx.query('INSERT INTO support_messages (ticket_id, admin_id, body, internal) VALUES ($1,$2,$3,true)', [id, a.id, `${b.escalated ? 'Escalated to finance' : 'Returned to support'}: ${b.reason}`]);
      await audit(tx, a, b.escalated ? 'support.escalate' : 'support.deescalate', { type: 'ticket', id }, {}, b.reason);
    });
  }
}
