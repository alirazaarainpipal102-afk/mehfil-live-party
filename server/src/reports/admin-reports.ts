import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { audit } from '../admin/audit.js';
import { LEAVES_ROOM, moderate, moderation } from '../admin/moderate.js';
import { assignment, requireStaff, staffWith } from '../admin/staff.js';
import { Admin, BLOCKED, Perm, type AdminCtx } from '../common/access.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { notify } from '../notifications/notify.js';
import { Rooms } from '../rooms/rooms.service.js';
import { findReference } from '../support/references.js';
import { KINDS } from './reports.js';

const uuid = z.uuid();
const list = z.object({
  /** Case number, or the ID number or username of the reporter or the reported person. */
  q: z.string().trim().max(60).default(''), status: z.enum(['open', 'investigating', 'closed', 'active']).optional(), kind: z.enum(KINDS).optional(),
  assigned: z.enum(['me', 'nobody']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const noteBody = z.object({ note: z.string().trim().min(3).max(2000) });
const closeBody = z.object({
  outcome: z.enum(['action_taken', 'no_violation', 'resolved', 'duplicate']), reason: z.string().trim().min(5).max(500),
  /** Sent to the person who reported. Without it they get a short standard message. */
  messageToReporter: z.string().trim().max(500).default(''),
});
const reopenBody = z.object({ reason: z.string().trim().min(5).max(500) });

@ApiTags('Admin: reports')
@Controller('v1/admin/reports')
export class AdminReportsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Rooms) private readonly rooms: Rooms) {}

  private async lock(tx: Sql, id: string, open = true) {
    const r = await tx.one('SELECT id, number, status, reporter_id, target_user_id, assigned_to FROM reports WHERE id = $1 FOR UPDATE', [id]);
    if (!r) throw notFound('Report');
    if (open && r.status === 'closed') throw conflict('case_closed', 'This case is closed. Reopen it first.');
    return r;
  }
  private history(tx: Sql, a: AdminCtx, id: string, action: string, reason: string) {
    return tx.query('INSERT INTO moderation_actions (report_id, admin_id, action, reason) VALUES ($1,$2,$3,$4)', [id, a.id, action, reason]);
  }
  /** Whoever works on a case first takes it. */
  private take(tx: Sql, a: AdminCtx, id: string) {
    return tx.query(`UPDATE reports SET status = 'investigating', assigned_to = coalesce(assigned_to, $2) WHERE id = $1`, [id, a.id]);
  }

  @Get('staff') @Perm('reports.review')
  staff() { return staffWith(this.db, 'reports.review'); }

  @Get() @Perm('reports.review')
  async list(@Admin() a: AdminCtx, @Query({ schema: list }) s: z.output<typeof list>) {
    const where = `($1 = '' OR r.number::text = $1 OR w.public_id::text = $1 OR w.username = $1 OR t.public_id::text = $1 OR t.username = $1)
      AND ($2::text IS NULL OR r.status = $2 OR ($2 = 'active' AND r.status <> 'closed')) AND ($3::text IS NULL OR r.kind = $3)
      AND ($4::text IS NULL OR ($4 = 'me' AND r.assigned_to = $5) OR ($4 = 'nobody' AND r.assigned_to IS NULL))`;
    const args = [s.q.replace(/^#/, ''), s.status ?? null, s.kind ?? null, s.assigned ?? null, a.id];
    const from = `FROM reports r JOIN users w ON w.id = r.reporter_id JOIN profiles wp ON wp.user_id = w.id LEFT JOIN users t ON t.id = r.target_user_id LEFT JOIN profiles tp ON tp.user_id = t.id LEFT JOIN admin_accounts x ON x.id = r.assigned_to`;
    const [reports, total] = await Promise.all([
      this.db.query(
        `SELECT r.id, r.number, r.kind, r.status, r.outcome, left(r.details, 140) AS details, r.created_at AS "createdAt", wp.display_name AS "reporterName", w.public_id AS "reporterPublicId",
           tp.display_name AS "targetName", t.public_id AS "targetPublicId", r.evidence->'room'->>'title' AS "roomTitle", r.evidence->'family'->>'name' AS "familyName", r.transaction_reference AS "transactionReference", x.name AS "assignedTo",
           (SELECT count(*)::int FROM reports o WHERE o.target_user_id = r.target_user_id AND o.status <> 'closed') AS "openAgainstTarget"
         ${from} WHERE ${where} ORDER BY r.number DESC LIMIT $6 OFFSET $7`, [...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n ${from} WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, reports };
  }

  @Get(':id') @Perm('reports.review')
  async one(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string) {
    const r = await this.db.one(
      `SELECT r.id, r.number, r.kind, r.status, r.outcome, r.details, r.evidence, r.transaction_reference AS "transactionReference", r.target_family_id AS "familyId", r.created_at AS "createdAt", r.closed_at AS "closedAt",
         r.assigned_to AS "assignedToId", x.name AS "assignedTo", r.reporter_id AS "reporterId", wp.display_name AS "reporterName", w.public_id AS "reporterPublicId",
         (SELECT count(*)::int FROM reports o WHERE o.reporter_id = r.reporter_id) AS "reporterReports",
         ARRAY(SELECT y.id FROM attachments y WHERE y.report_id = r.id ORDER BY y.created_at, y.id) AS "attachmentIds"
       FROM reports r JOIN users w ON w.id = r.reporter_id JOIN profiles wp ON wp.user_id = w.id LEFT JOIN admin_accounts x ON x.id = r.assigned_to WHERE r.id = $1`, [id]);
    if (!r) throw notFound('Report');
    const target = `(SELECT target_user_id FROM reports WHERE id = $1)`;
    const [person, history, past, others, transaction] = await Promise.all([
      this.db.one(
        `SELECT u.id, u.public_id AS "publicId", u.username, p.display_name AS "displayName", CASE WHEN ${BLOCKED} OR u.status = 'active' THEN u.status ELSE 'active' END AS status, u.status_until AS "statusUntil",
           u.messaging_blocked_until AS "messagingBlockedUntil", u.rooms_blocked_until AS "roomsBlockedUntil", u.created_at AS "createdAt"
         FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ${target}`, [id]),
      this.db.query('SELECT m.id, m.action, m.reason, m.until, m.at, x.name AS "adminName" FROM moderation_actions m JOIN admin_accounts x ON x.id = m.admin_id WHERE m.report_id = $1 ORDER BY m.id', [id]),
      this.db.query(`SELECT m.id, m.action, m.reason, m.until, m.at, x.name AS "adminName" FROM moderation_actions m JOIN admin_accounts x ON x.id = m.admin_id
        WHERE m.user_id = ${target} AND m.report_id IS DISTINCT FROM $1 ORDER BY m.id DESC LIMIT 20`, [id]),
      this.db.query(`SELECT id, number, kind, status, outcome, created_at AS "createdAt" FROM reports WHERE target_user_id = ${target} AND id <> $1 ORDER BY number DESC LIMIT 20`, [id]),
      findReference(this.db, a, r.reporterId, r.transactionReference),
    ]);
    return { ...r, target: person ?? null, history, pastActions: past, otherReports: others, transaction };
  }

  @Put(':id/assignee') @Perm('reports.review') @HttpCode(204)
  async assign(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: assignment }) b: z.output<typeof assignment>) {
    await this.db.tx(async (tx) => {
      const r = await this.lock(tx, id), to = b.adminId ? await requireStaff(tx, 'reports.review', b.adminId) : null;
      await tx.query(`UPDATE reports SET assigned_to = $2, status = CASE WHEN $2::uuid IS NULL THEN 'open' ELSE 'investigating' END WHERE id = $1`, [id, b.adminId]);
      await this.history(tx, a, id, 'assign_case', to ? `Assigned to ${to.name}` : 'Assigned to nobody');
      await audit(tx, a, 'report.assign', { type: 'report', id }, { from: r.assigned_to, to: b.adminId });
    });
  }

  @Post(':id/notes') @Perm('reports.review') @HttpCode(204)
  async note(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: noteBody }) b: z.output<typeof noteBody>) {
    await this.db.tx(async (tx) => {
      await this.lock(tx, id);
      await this.take(tx, a, id);
      await this.history(tx, a, id, 'note', b.note);
      await audit(tx, a, 'report.note', { type: 'report', id });
    });
  }

  /** Warn, restrict, suspend or ban the reported person as part of this case. Needs the same role as on the user's page. */
  @Post(':id/action') @Perm('reports.review', { confirm: true }) @HttpCode(204)
  async act(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: moderation }) b: z.output<typeof moderation>) {
    const person = await this.db.tx(async (tx) => {
      const r = await this.lock(tx, id);
      if (!r.target_user_id) throw conflict('no_target', 'This report is not about a person.');
      await moderate(tx, a, r.target_user_id, b, id);
      await this.take(tx, a, id);
      return r.target_user_id as string;
    });
    if (LEAVES_ROOM.includes(b.action)) await this.rooms.evict(person);
  }

  @Post(':id/close') @Perm('reports.review') @HttpCode(204)
  async close(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: closeBody }) b: z.output<typeof closeBody>) {
    await this.db.tx(async (tx) => {
      const r = await this.lock(tx, id);
      await tx.query(`UPDATE reports SET status = 'closed', outcome = $2, closed_at = now(), closed_by = $3, assigned_to = coalesce(assigned_to, $3) WHERE id = $1`, [id, b.outcome, a.id]);
      await this.history(tx, a, id, 'close_case', `${b.outcome.replace('_', ' ')}: ${b.reason}`);
      await notify(tx, r.reporter_id, 'report', {
        en: { title: `Your report #${r.number}`, body: b.messageToReporter || 'We have reviewed your report and closed it. Thank you for helping to keep Mehfil Live safe.' },
        ur: { title: `آپ کی رپورٹ #${r.number}`, body: b.messageToReporter || 'ہم نے آپ کی رپورٹ کا جائزہ لے کر اسے بند کر دیا ہے۔ محفل لائیو کو محفوظ رکھنے میں مدد کا شکریہ۔' },
      }, { reportId: id });
      await audit(tx, a, 'report.close', { type: 'report', id }, { outcome: b.outcome }, b.reason);
    });
  }

  @Post(':id/reopen') @Perm('reports.review') @HttpCode(204)
  async reopen(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: reopenBody }) b: z.output<typeof reopenBody>) {
    try {
      await this.db.tx(async (tx) => {
        const r = await this.lock(tx, id, false);
        if (r.status !== 'closed') throw conflict('case_open', 'This case is already open.');
        await tx.query(`UPDATE reports SET status = 'investigating', outcome = NULL, closed_at = NULL, closed_by = NULL WHERE id = $1`, [id]);
        await this.history(tx, a, id, 'reopen_case', b.reason);
        await audit(tx, a, 'report.reopen', { type: 'report', id }, {}, b.reason);
      });
    } catch (e) {
      if (isDuplicate(e, 'reports_one_open')) throw conflict('newer_case', 'The same person has already opened a newer case about this.');
      throw e;
    }
  }
}
