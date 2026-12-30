import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, Perm, type AdminCtx } from '../common/access.js';
import { Db } from '../common/db.js';
import { conflict, notFound } from '../common/errors.js';
import { Families, familyFields, familyRoom, MEMBER_ACTIONS, type Change } from '../social/families.js';
import { FAMILY, FAMILY_FROM, period, placeOf, ranking } from '../social/family-ranking.js';
import { PLACES, steps, TASKS, tasksOf } from '../social/family-tasks.js';
import { Rooms } from '../rooms/rooms.service.js';
import { PERSON } from '../rooms/snapshot.js';
import { audit } from './audit.js';

const id = { schema: z.uuid() };
const reason = z.string().trim().min(5).max(500);
const search = z.object({
  q: z.string().trim().max(60).default(''), status: z.enum(['active', 'suspended', 'closed']).optional(), reported: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
/** Staff may take a logo away, never choose one. */
const update = z.object(familyFields).partial().extend({ logoUrl: z.literal('').optional(), reason }).strict();
const status = z.object({ action: z.enum(['suspend', 'reinstate', 'close']), reason }).strict();
const member = z.object({ userId: z.uuid(), action: z.enum(MEMBER_ACTIONS), reason }).strict();
const settings = z.object({ maxMembers: z.number().int().min(2).max(1000), placesPerLevel: z.number().int().min(0).max(50), strangerMessages: z.number().int().min(1).max(50), reason }).strict();
const tasks = z.object({
  tasks: z.array(z.object({ key: z.enum(TASKS), goal: z.number().int().min(1).max(1_000_000), points: z.number().int().min(1).max(10_000), enabled: z.boolean() }).strict()).min(1).max(TASKS.length)
    .refine((l) => new Set(l.map((x) => x.key)).size === l.length, 'each task once'), reason,
}).strict();
const KEYS = { maxMembers: 'family_max_members', placesPerLevel: 'family_places_per_level', strangerMessages: 'stranger_messages' } as const;
const REPORTS = `(SELECT count(*)::int FROM reports x WHERE x.target_family_id = f.id AND x.status <> 'closed')`;
/** Family chat is private: administrators see numbers here, and the messages themselves only as evidence in a report. */
const SINCE = `now() - interval '30 days'`;

@ApiTags('Admin: families')
@Controller('v1/admin/families')
export class AdminFamiliesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Families) private readonly families: Families, @Inject(Rooms) private readonly rooms: Rooms) {}

  /** Saved in the same transaction as the change. */
  private log = (a: AdminCtx, action: string, detail: object, why: string) => ({ tx, family }: Change) => audit(tx, a, `family.${action}`, { type: 'family', id: family.id }, detail, why);

  /** Finds by family ID, name or tag, or by the owner's ID, name or username. */
  @Get() @Perm('families.manage')
  async list(@Query({ schema: search }) s: z.output<typeof search>) {
    const args = [s.q, `%${s.q.replace(/[\\%_]/g, '\\$&')}%`, s.status ?? null, s.reported === 'true'];
    const where = `($1 = '' OR f.public_id::text = $1 OR u.public_id::text = $1 OR f.tag = upper($1) OR f.name::text ILIKE $2 OR p.display_name ILIKE $2 OR u.username::text ILIKE $2) AND ($3::text IS NULL OR f.status = $3) AND (NOT $4 OR ${REPORTS} > 0)`;
    const [families, total] = await Promise.all([
      this.db.query(`SELECT ${FAMILY}, ${REPORTS} AS "openReports" FROM ${FAMILY_FROM} WHERE ${where} ORDER BY f.status = 'closed', members DESC, f.created_at DESC, f.id LIMIT $5 OFFSET $6`, [...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n FROM ${FAMILY_FROM} WHERE ${where}`, args),
    ]);
    return { total: total!.n as number, page: s.page, families };
  }

  /** As people see it in the app, with the number of members who sent gifts. */
  @Get('ranking') @Perm('families.manage')
  ranking(@Query({ schema: period }) q: z.output<typeof period>) { return ranking(this.db, q.period, 100); }

  @Get('settings') @Perm('families.manage')
  async settings() {
    const s = Object.fromEntries((await this.db.query('SELECT key, value FROM app_settings WHERE key = ANY($1)', [Object.values(KEYS)])).map((r) => [r.key, r.value]));
    return { maxMembers: s.family_max_members as number, placesPerLevel: s.family_places_per_level as number, strangerMessages: s.stranger_messages as number };
  }
  @Put('settings') @Perm('families.manage') @HttpCode(204)
  async setSettings(@Admin() a: AdminCtx, @Body({ schema: settings }) { reason: why, ...b }: z.output<typeof settings>) {
    await this.db.tx(async (tx) => {
      const before: Record<string, unknown> = {};
      for (const [k, key] of Object.entries(KEYS)) {
        before[k] = (await tx.one('SELECT value FROM app_settings WHERE key = $1 FOR UPDATE', [key]))!.value;
        await tx.query('UPDATE app_settings SET value = $2, updated_by = $3, updated_at = now() WHERE key = $1', [key, JSON.stringify(b[k as keyof typeof b]), a.id]);
      }
      await audit(tx, a, 'family.settings', { type: 'settings', id: 'families' }, { before, after: b }, why);
    });
  }

  /** What families do together, and the points each task gives. */
  @Get('tasks') @Perm('families.manage')
  taskList() { return this.db.query('SELECT key, per, goal, points, enabled FROM family_tasks ORDER BY sort_order'); }
  @Put('tasks') @Perm('families.manage') @HttpCode(204)
  async setTasks(@Admin() a: AdminCtx, @Body({ schema: tasks }) b: z.output<typeof tasks>) {
    await this.db.tx(async (tx) => {
      const before = await tx.query('SELECT key, goal, points, enabled FROM family_tasks ORDER BY sort_order FOR UPDATE');
      for (const x of b.tasks) await tx.query('UPDATE family_tasks SET goal = $2, points = $3, enabled = $4 WHERE key = $1', [x.key, x.goal, x.points, x.enabled]);
      await audit(tx, a, 'family.tasks', { type: 'settings', id: 'family_tasks' }, { before, after: b.tasks }, b.reason);
    });
  }

  @Get(':id') @Perm('families.manage')
  async detail(@Param('id', id) family: string) {
    const f = await this.db.one(`SELECT ${FAMILY}, f.points, ${PLACES} AS "maxMembers", f.status_reason AS "statusReason", ${REPORTS} AS "openReports" FROM ${FAMILY_FROM} WHERE f.id = $1`, [family]);
    if (!f) throw notFound('Family');
    const [people, waiting, activity, log, reports, week, month, room, tasks] = await Promise.all([
      this.db.query(
        `SELECT ${PERSON} AS person, m.role, m.joined_at AS "joinedAt", u.last_seen_at AS "lastSeenAt",
           (SELECT count(*)::int FROM messages x WHERE x.family_id = m.family_id AND x.sender_id = m.user_id AND x.created_at > ${SINCE}) AS messages,
           (SELECT coalesce(round(sum(extract(epoch FROM s.ended_at - s.started_at)) / 60), 0)::int FROM mic_sessions s WHERE s.user_id = m.user_id AND s.started_at > greatest(m.joined_at, ${SINCE})) AS "micMinutes",
           (SELECT coalesce(sum(g.quantity), 0)::int FROM gift_transactions g WHERE g.sender_id = m.user_id AND g.status = 'completed' AND g.created_at > greatest(m.joined_at, ${SINCE})) AS "giftsSent"
         FROM family_members m JOIN users u ON u.id = m.user_id JOIN profiles p ON p.user_id = u.id WHERE m.family_id = $1
         ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'elder' THEN 1 ELSE 2 END, m.joined_at, u.id`, [family]),
      this.db.query(`SELECT ${PERSON} AS person, r.kind, r.created_at AS "createdAt" FROM family_requests r JOIN users u ON u.id = r.user_id JOIN profiles p ON p.user_id = u.id WHERE r.family_id = $1 ORDER BY r.created_at LIMIT 200`, [family]),
      this.db.one(
        `SELECT (SELECT count(*)::int FROM messages WHERE family_id = $1 AND created_at > ${SINCE}) AS messages, (SELECT count(DISTINCT sender_id)::int FROM messages WHERE family_id = $1 AND created_at > ${SINCE}) AS writers,
           (SELECT count(*)::int FROM family_log WHERE family_id = $1 AND action = 'joined' AND at > ${SINCE}) AS joined, (SELECT count(*)::int FROM family_log WHERE family_id = $1 AND action IN ('left','remove','account_deleted') AND at > ${SINCE}) AS gone,
           (SELECT count(*)::int FROM family_members m JOIN users u ON u.id = m.user_id WHERE m.family_id = $1 AND u.last_seen_at > now() - interval '7 days') AS "activeThisWeek"`, [family]),
      this.db.query(
        `SELECT l.id, l.action, l.detail, l.at, x.name AS "adminName", (SELECT display_name FROM profiles WHERE user_id = l.actor_id) AS "actorName", (SELECT display_name FROM profiles WHERE user_id = l.user_id) AS "userName"
         FROM family_log l LEFT JOIN admin_accounts x ON x.id = l.admin_id WHERE l.family_id = $1 ORDER BY l.id DESC LIMIT 100`, [family]),
      this.db.query('SELECT id, number, status, outcome, created_at AS "createdAt" FROM reports WHERE target_family_id = $1 ORDER BY number DESC LIMIT 50', [family]),
      placeOf(this.db, family, 'week'), placeOf(this.db, family, 'month'), familyRoom(this.db, family), tasksOf(this.db, family),
    ]);
    return { ...f, ...steps(f.level), people, waiting, activity, log, reports, week, month, room, tasks };
  }

  @Put(':id') @Perm('families.manage') @HttpCode(204)
  update(@Admin() a: AdminCtx, @Param('id', id) family: string, @Body({ schema: update }) { reason: why, ...b }: z.output<typeof update>) {
    return this.families.update(family, { admin: a.id }, b, this.log(a, 'update', b, why));
  }

  /** Suspend: nobody can chat, join, invite or change anything; members may still leave. Close: gone for good, and everybody is free to join another family. */
  @Post(':id/status') @Perm('families.manage') @HttpCode(204)
  async status(@Admin() a: AdminCtx, @Param('id', id) family: string, @Body({ schema: status }) b: z.output<typeof status>) {
    const log = this.log(a, b.action, {}, b.reason);
    if (b.action === 'close') return this.families.close(family, { admin: a.id }, async (c) => { await this.families.say(c, c.family.owner_id, 'Mehfil Live closed this family.', 'محفل لائیو نے یہ فیملی بند کر دی ہے۔'); await log(c); }, b.reason);
    await this.families.change(family, async (c) => {
      const suspend = b.action === 'suspend';
      if ((c.family.status === 'suspended') === suspend) throw conflict('no_change', suspend ? 'This family is already suspended.' : 'This family is not suspended.');
      await c.tx.query('UPDATE families SET status = $2, status_reason = $3 WHERE id = $1', [family, suspend ? 'suspended' : 'active', suspend ? b.reason : null]);
      if (suspend) await this.rooms.endFamilyRoom(c.tx, c.out, family, false);
      await this.families.log(c, suspend ? 'suspended' : 'reinstated', { admin: a.id });
      await (suspend ? this.families.say(c, c.family.owner_id, 'Mehfil Live suspended this family.', 'محفل لائیو نے یہ فیملی معطل کر دی ہے۔') : this.families.say(c, c.family.owner_id, 'This family is open again.', 'یہ فیملی دوبارہ کھل گئی ہے۔'));
      await log(c);
    }, true);
  }

  @Post(':id/members') @Perm('families.manage') @HttpCode(204)
  member(@Admin() a: AdminCtx, @Param('id', id) family: string, @Body({ schema: member }) b: z.output<typeof member>) {
    return this.families.member(family, { admin: a.id }, b.userId, b.action, this.log(a, b.action, { userId: b.userId }, b.reason));
  }
}
