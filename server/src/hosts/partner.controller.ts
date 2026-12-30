import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Me, UserOnly, type UserCtx } from '../common/access.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { Hosts, notify, PERSON } from './hosts.js';
import { monthKey } from './month.js';

const uuid = z.uuid();
const byMonth = z.object({ month: monthKey.optional() });
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,12}$/, 'not an agency code');
const hostApplication = z.object({ about: z.string().trim().min(5).max(500), agencyCode: code.optional(), adult: z.literal(true) }).strict();
const agencyApplication = z.object({ name: z.string().trim().min(3).max(40), contact: z.string().trim().min(5).max(100), adult: z.literal(true) }).strict();
const joinBody = z.object({ agencyCode: code }).strict();
const answer = z.object({ accept: z.boolean() }).strict();
const invite = z.object({ publicId: z.number().int().positive() }).strict();

@ApiTags('Host dashboard') @ApiBearerAuth()
@Controller('v1/me/host')
export class MyHostController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Hosts) private readonly hosts: Hosts, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** The signed-in person's host work: this month, pay rules in force, history and invitations. `host` is null for someone who never applied. */
  @Get() @UserOnly()
  async get(@Me() me: UserCtx, @Query({ schema: byMonth }) q: z.output<typeof byMonth>) {
    const month = this.hosts.month(q.month);
    const host = await this.db.one(`SELECT status, about, decision_reason AS "reason", applied_at AS "appliedAt", approved_at AS "approvedAt", target_minutes AS "targetMinutes", target_earnings AS "targetEarnings" FROM hosts WHERE user_id = $1`, [me.id]);
    const [agency, requests, rules, earningsPerUsd, report] = await Promise.all([
      this.db.one(`SELECT a.name, a.code, m.role, m.joined_at AS "joinedAt" FROM agency_members m JOIN agencies a ON a.id = m.agency_id WHERE m.user_id = $1`, [me.id]),
      this.db.query(`SELECT r.id, r.kind, a.name AS "agencyName", a.code AS "agencyCode", r.created_at AS "createdAt" FROM agency_requests r JOIN agencies a ON a.id = r.agency_id WHERE r.user_id = $1 AND r.status = 'pending' ORDER BY r.created_at DESC`, [me.id]),
      this.hosts.rules(month), this.hosts.usdRate(),
      host?.approvedAt ? this.hosts.hostReport(me.id, month) : null,
    ]);
    return { host: host ?? null, agency: agency ?? null, requests, rules, earningsPerUsd, report };
  }

  @Post('apply') @UserOnly() @HttpCode(204)
  async apply(@Me() me: UserCtx, @Body({ schema: hostApplication }) b: z.output<typeof hostApplication>) {
    await this.limiter.hit(`partner:apply:${me.id}`, 5, 86400);
    await this.db.tx(async (tx) => {
      await this.hosts.lockAdult(tx, me.id);
      const h = await tx.one('SELECT status FROM hosts WHERE user_id = $1', [me.id]);
      if (h && h.status !== 'rejected') throw conflict('already_applied', h.status === 'applied' ? 'Your application is waiting for a decision.' : 'You are already a host.');
      await tx.query(`INSERT INTO hosts (user_id, about) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET status = 'applied', about = $2, applied_at = now(), decided_by = NULL, decision_reason = NULL`, [me.id, b.about]);
      if (b.agencyCode) await this.ask(tx, me.id, b.agencyCode);
    });
  }

  private async ask(tx: Sql, userId: string, agencyCode: string) {
    const a = await tx.one(`SELECT id, owner_id FROM agencies WHERE code = $1 AND status = 'approved'`, [agencyCode]);
    if (!a) throw notFound('Agency');
    if (await tx.one('SELECT 1 FROM agency_members WHERE user_id = $1', [userId])) throw conflict('already_in_agency', 'Leave your agency first.');
    const r = await tx.one(`INSERT INTO agency_requests (agency_id, user_id, kind, created_by) VALUES ($1, $2, 'request', $2) ON CONFLICT DO NOTHING RETURNING id`, [a.id, userId]);
    if (r) await notify(tx, a.owner_id, 'agency_request', 'A host wants to join your agency', '', { requestId: r.id });
  }
  /** Asks an agency to take this host. The agency accepts or declines. */
  @Post('join') @UserOnly() @HttpCode(204)
  async join(@Me() me: UserCtx, @Body({ schema: joinBody }) b: z.output<typeof joinBody>) {
    await this.limiter.hit(`partner:join:${me.id}`, 20, 86400);
    await this.db.tx(async (tx) => {
      await this.hosts.lockUser(tx, me.id);
      if (!await tx.one(`SELECT 1 FROM hosts WHERE user_id = $1 AND status IN ('applied','approved')`, [me.id])) throw conflict('not_a_host', 'Apply as a host first.');
      await this.ask(tx, me.id, b.agencyCode);
    });
  }
  /** Accepts or declines an invitation, or withdraws one's own request (`accept: false`). */
  @Post('requests/:id') @UserOnly() @HttpCode(204)
  async decide(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: answer }) b: z.output<typeof answer>) {
    await this.db.tx(async (tx) => {
      await this.hosts.lockUser(tx, me.id);
      const r = await tx.one(`SELECT agency_id, kind FROM agency_requests WHERE id = $1 AND user_id = $2 AND status = 'pending' FOR UPDATE`, [id, me.id]);
      if (!r) throw notFound('Invitation');
      if (!b.accept) return void await tx.query(`UPDATE agency_requests SET status = $2, decided_at = now() WHERE id = $1`, [id, r.kind === 'request' ? 'cancelled' : 'declined']);
      if (r.kind !== 'invitation') throw forbidden('not_yours', 'The agency must accept this.');
      await this.hosts.join(tx, me.id, r.agency_id, 'host');
      const a = (await tx.one('SELECT owner_id FROM agencies WHERE id = $1', [r.agency_id]))!;
      await notify(tx, a.owner_id, 'agency_joined', 'A host accepted your invitation');
    });
  }
  /** Leaves the agency. Gifts received until now still count for it. */
  @Delete('agency') @UserOnly() @HttpCode(204)
  async leave(@Me() me: UserCtx) {
    await this.db.tx(async (tx) => {
      await this.hosts.lockUser(tx, me.id);
      const id = await this.hosts.leave(tx, me.id);
      const a = (await tx.one('SELECT owner_id FROM agencies WHERE id = $1', [id]))!;
      await notify(tx, a.owner_id, 'agency_left', 'A host left your agency');
    });
  }
}

@ApiTags('Agency dashboard') @ApiBearerAuth()
@Controller('v1/me/agency')
export class MyAgencyController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Hosts) private readonly hosts: Hosts, @Inject(Limiter) private readonly limiter: Limiter) {}

  /** The agency this person owns or manages. Managers see hosts and targets, not commission. */
  @Get() @UserOnly()
  async get(@Me() me: UserCtx, @Query({ schema: byMonth }) q: z.output<typeof byMonth>) {
    const month = this.hosts.month(q.month);
    const a = await this.db.one(
      `SELECT a.id, a.name, a.code, a.status, a.decision_reason AS "reason", a.contact, a.applied_at AS "appliedAt", a.approved_at AS "approvedAt", a.owner_id = $1 AS owner
       FROM agencies a WHERE a.owner_id = $1 OR a.id = (SELECT agency_id FROM agency_members WHERE user_id = $1 AND role = 'manager')
       ORDER BY a.status = 'rejected', a.applied_at DESC LIMIT 1`, [me.id]);
    if (!a) return { agency: null, requests: [], report: null, earningsPerUsd: await this.hosts.usdRate() };
    const [requests, report, earningsPerUsd] = await Promise.all([
      this.db.query(`SELECT r.id, r.kind, ${PERSON}, h.status AS "hostStatus", r.created_at AS "createdAt" FROM agency_requests r JOIN users u ON u.id = r.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN hosts h ON h.user_id = u.id
        WHERE r.agency_id = $1 AND r.status = 'pending' ORDER BY r.created_at DESC LIMIT 200`, [a.id]),
      a.approvedAt ? this.hosts.agencyReport(a.id, month) : null, this.hosts.usdRate(),
    ]);
    if (report && !a.owner) {
      report.history = [];
      if (report.stats) report.stats = { ...report.stats, commission: null, commissionBps: null };
    }
    return { agency: { ...a, contact: a.owner ? a.contact : null }, requests, report, earningsPerUsd };
  }

  @Post('apply') @UserOnly() @HttpCode(204)
  async apply(@Me() me: UserCtx, @Body({ schema: agencyApplication }) b: z.output<typeof agencyApplication>) {
    await this.limiter.hit(`partner:apply:${me.id}`, 5, 86400);
    try {
      await this.db.tx(async (tx) => {
        await this.hosts.lockAdult(tx, me.id);
        if (await tx.one('SELECT 1 FROM agency_members WHERE user_id = $1', [me.id])) throw conflict('already_in_agency', 'Leave your agency first.');
        // Reuses a rejected application, so its name is free again.
        const old = await tx.one(`SELECT id FROM agencies WHERE owner_id = $1 AND status = 'rejected' ORDER BY applied_at DESC LIMIT 1`, [me.id]);
        if (old) await tx.query(`UPDATE agencies SET name = $2, contact = $3, status = 'applied', applied_at = now(), decided_by = NULL, decision_reason = NULL WHERE id = $1`, [old.id, b.name, b.contact]);
        else await tx.query('INSERT INTO agencies (name, contact, owner_id) VALUES ($1, $2, $3)', [b.name, b.contact, me.id]);
      });
    } catch (e) {
      if (isDuplicate(e, 'agencies_name_key')) throw conflict('name_taken', 'An agency with this name exists.');
      if (isDuplicate(e, 'agencies_one_per_owner')) throw conflict('already_applied', 'You already have an agency or an application.');
      throw e;
    }
  }

  /** The active agency this person may manage. */
  private async mine(tx: Sql, userId: string) {
    const a = await tx.one(`SELECT a.id, a.name, a.status FROM agency_members m JOIN agencies a ON a.id = m.agency_id WHERE m.user_id = $1 AND m.role IN ('owner','manager')`, [userId]);
    if (!a) throw forbidden('no_agency', 'You do not manage an agency.');
    if (a.status !== 'approved') throw conflict('agency_not_active', 'This agency is not active.');
    return a;
  }
  @Post('invitations') @UserOnly() @HttpCode(204)
  async invite(@Me() me: UserCtx, @Body({ schema: invite }) b: z.output<typeof invite>) {
    await this.limiter.hit(`partner:invite:${me.id}`, 100, 86400);
    await this.db.tx(async (tx) => {
      const a = await this.mine(tx, me.id), userId = await this.hosts.userByPublicId(tx, b.publicId);
      await this.hosts.lockUser(tx, userId);
      if (!await tx.one(`SELECT 1 FROM hosts WHERE user_id = $1 AND status = 'approved'`, [userId])) throw conflict('not_a_host', 'This person is not an approved host.');
      const open = await tx.one(`SELECT kind FROM agency_requests WHERE agency_id = $1 AND user_id = $2 AND status = 'pending'`, [a.id, userId]);
      if (open?.kind === 'request') return void await this.hosts.join(tx, userId, a.id, 'host'); // They had already asked.
      if (open) throw conflict('already_invited', 'This host is already invited.');
      if (await tx.one('SELECT 1 FROM agency_members WHERE user_id = $1', [userId])) throw conflict('already_in_agency', 'This person is already in an agency.');
      const r = (await tx.one(`INSERT INTO agency_requests (agency_id, user_id, kind, created_by) VALUES ($1, $2, 'invitation', $3) RETURNING id`, [a.id, userId, me.id]))!;
      await notify(tx, userId, 'agency_invitation', `${a.name} invited you to join`, 'Open your host dashboard to accept or decline.', { requestId: r.id });
    });
  }
  /** Accepts or declines a host's request, or withdraws an invitation (`accept: false`). */
  @Post('requests/:id') @UserOnly() @HttpCode(204)
  async decide(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: answer }) b: z.output<typeof answer>) {
    await this.db.tx(async (tx) => {
      const a = await this.mine(tx, me.id);
      const who = await tx.one('SELECT user_id FROM agency_requests WHERE id = $1 AND agency_id = $2', [id, a.id]);
      if (!who) throw notFound('Request');
      await this.hosts.lockUser(tx, who.user_id);
      const r = await tx.one(`SELECT kind FROM agency_requests WHERE id = $1 AND status = 'pending' FOR UPDATE`, [id]);
      if (!r) throw conflict('already_decided', 'This request was already decided.');
      if (!b.accept) {
        await tx.query(`UPDATE agency_requests SET status = $2, decided_at = now() WHERE id = $1`, [id, r.kind === 'invitation' ? 'cancelled' : 'declined']);
        if (r.kind === 'request') await notify(tx, who.user_id, 'agency_declined', `${a.name} did not accept your request`);
        return;
      }
      if (r.kind !== 'request') throw forbidden('not_yours', 'The host must accept this.');
      await this.hosts.join(tx, who.user_id, a.id, 'host');
      await notify(tx, who.user_id, 'agency_accepted', `You joined ${a.name}`);
    });
  }
  /** Removes a host. What they earned for the agency until now still counts. */
  @Delete('hosts/:id') @UserOnly() @HttpCode(204)
  async remove(@Me() me: UserCtx, @Param('id', { schema: uuid }) id: string) {
    await this.db.tx(async (tx) => {
      const a = await this.mine(tx, me.id);
      await this.hosts.lockUser(tx, id);
      if (!await tx.one(`SELECT 1 FROM agency_members WHERE user_id = $1 AND agency_id = $2 AND role = 'host'`, [id, a.id])) throw notFound('Host');
      await this.hosts.leave(tx, id, a.id);
      await notify(tx, id, 'agency_removed', `You are no longer in ${a.name}`);
    });
  }
}
