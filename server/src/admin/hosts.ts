import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, BLOCKED, Perm, type AdminCtx } from '../common/access.js';
import { Db, isDuplicate, type Sql } from '../common/db.js';
import { bad, conflict, notFound } from '../common/errors.js';
import { AGENCY_MONTH, HOST_MONTH, Hosts, notify, PERSON } from '../hosts/hosts.js';
import { currentMonth, firstDay, monthKey } from '../hosts/month.js';
import { audit } from './audit.js';

const uuid = z.uuid();
const reason = z.string().trim().min(5).max(500);
const money = z.number().int().min(0).max(1e12);
const list = z.object({
  q: z.string().trim().max(60).default(''), status: z.enum(['applied', 'approved', 'rejected', 'suspended']).optional(), agencyId: z.uuid().optional(), month: monthKey.optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25),
});
const byMonth = z.object({ month: monthKey.optional() });
const targets = { targetMinutes: z.number().int().min(0).max(44_640), targetEarnings: money };
const createHost = z.object({ publicId: z.number().int().positive(), ...targets, reason }).strict();
const targetBody = z.object({ ...targets, reason }).strict();
const decision = z.object({ action: z.enum(['approve', 'reject', 'suspend', 'reactivate']), reason }).strict();
const membership = z.object({ agencyId: z.uuid().nullable(), role: z.enum(['host', 'manager']).default('host'), reason }).strict();

const terms = z.object({ commissionBps: z.number().int().min(0).max(5000), monthlyTarget: money, targetRequired: z.boolean() }).strict()
  .refine((t) => !t.targetRequired || t.monthlyTarget > 0, 'a required target must be above zero');
type Terms = z.output<typeof terms>;
const agencyName = z.string().trim().min(3).max(40), agencyCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,12}$/, '3 to 12 letters and digits');
const createAgency = z.object({ name: agencyName, ownerPublicId: z.number().int().positive(), contact: z.string().trim().max(100).default(''), code: agencyCode.optional(), terms, reason }).strict();
const agencyDecision = z.object({ action: z.enum(['approve', 'reject', 'suspend', 'reactivate']), code: agencyCode.optional(), terms: terms.optional(), reason }).strict();
const agencyEdit = z.object({ name: agencyName.optional(), code: agencyCode.optional(), ownerPublicId: z.number().int().positive().optional(), reason }).strict();
const termsBody = z.object({ terms, from: monthKey, reason }).strict();
const LONGEST = { day: 1440, week: 10_080, month: 44_640 };
const rule = z.object({
  period: z.enum(['day', 'week', 'month']).default('month'),
  name: z.string().trim().min(2).max(60), description: z.string().trim().max(500).default(''), minMinutes: z.number().int().min(0).max(44_640), minGiftEarnings: money, rewardEarnings: money.min(1),
  from: monthKey, reason,
}).strict().refine((r) => r.minMinutes > 0 || r.minGiftEarnings > 0, 'a rule needs minutes or gift earnings')
  .refine((r) => r.minMinutes <= LONGEST[r.period], 'more minutes than there are in this time');
const defaultsBody = z.object({ commissionBps: z.number().int().min(0).max(5000), agencyTarget: money, ...targets, reason }).strict();
const DEFAULTS = { commissionBps: 'agency_default_commission_bps', agencyTarget: 'agency_default_target', targetMinutes: 'host_default_target_minutes', targetEarnings: 'host_default_target_earnings' } as const;
const readDefaults = async (sql: Sql, lock = ''): Promise<Record<keyof typeof DEFAULTS, number>> => {
  const s = Object.fromEntries((await sql.query(`SELECT key, value FROM app_settings WHERE key = ANY($1) ORDER BY key ${lock}`, [Object.values(DEFAULTS)])).map((r) => [r.key, r.value]));
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, key]) => [k, s[key]])) as Record<keyof typeof DEFAULTS, number>;
};
const endRule = z.object({ until: monthKey, reason }).strict();

type Action = 'approve' | 'reject' | 'suspend' | 'reactivate';
const STEPS: Record<Action, { from: string[]; to: string }> = {
  approve: { from: ['applied', 'rejected'], to: 'approved' }, reject: { from: ['applied'], to: 'rejected' },
  suspend: { from: ['approved'], to: 'suspended' }, reactivate: { from: ['suspended'], to: 'approved' },
};
function step(action: Action, status: string) {
  if (!STEPS[action].from.includes(status)) throw conflict('wrong_status', `Not possible while the status is "${status}".`);
  return STEPS[action].to;
}
const DONE: Record<Action, string> = { approve: 'approved', reject: 'not accepted', suspend: 'suspended', reactivate: 'active again' };
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const notPast = (month: string) => { if (month < currentMonth()) throw bad('past_month', 'Past months keep the numbers they had. Choose this month or a later one.'); };

@ApiTags('Admin: hosts')
@Controller('v1/admin/hosts')
export class AdminHostsController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Hosts) private readonly hosts: Hosts) {}

  /** Best month first. `rank` compares approved hosts by gift earnings in the chosen month. */
  @Get() @Perm('hosts.read')
  async list(@Query({ schema: list }) s: z.output<typeof list>) {
    const month = this.hosts.month(s.month);
    const from = `FROM hosts h JOIN users u ON u.id = h.user_id JOIN profiles p ON p.user_id = u.id
      LEFT JOIN agency_members m ON m.user_id = h.user_id LEFT JOIN agencies a ON a.id = m.agency_id`;
    const where = (n: number) => `($${n} = '' OR u.public_id::text = $${n} OR u.username::text ILIKE $${n + 1} OR p.display_name ILIKE $${n + 1}) AND ($${n + 2}::text IS NULL OR h.status = $${n + 2}) AND ($${n + 3}::uuid IS NULL OR m.agency_id = $${n + 3})`;
    const args = [s.q, like(s.q), s.status ?? null, s.agencyId ?? null];
    const [hosts, total, counts] = await Promise.all([
      this.db.query(
        `WITH stats AS (SELECT x.*, rank() OVER (ORDER BY x.gift_earnings DESC)::int AS rank FROM (${HOST_MONTH}) x JOIN hosts h ON h.user_id = x.host_id WHERE h.status = 'approved'
           UNION ALL SELECT x.*, NULL FROM (${HOST_MONTH}) x JOIN hosts h ON h.user_id = x.host_id WHERE h.status <> 'approved')
         SELECT h.user_id AS "userId", ${PERSON}, h.status, ${BLOCKED} AS blocked, h.applied_at AS "appliedAt", h.target_minutes AS "targetMinutes", h.target_earnings AS "targetEarnings",
           a.id AS "agencyId", a.name AS "agencyName", coalesce(x.minutes, 0) AS minutes, coalesce(x.gift_earnings, 0) AS "giftEarnings", coalesce(x.reward, 0) AS reward, x.rank
         ${from} LEFT JOIN stats x ON x.host_id = h.user_id WHERE ${where(2)}
         ORDER BY h.status = 'applied' DESC, x.gift_earnings DESC NULLS LAST, x.minutes DESC NULLS LAST, h.applied_at DESC, h.user_id LIMIT $6 OFFSET $7`, [firstDay(month), ...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n ${from} WHERE ${where(1)}`, args),
      this.db.one(`SELECT count(*) FILTER (WHERE status = 'applied')::int AS applied, count(*) FILTER (WHERE status = 'approved')::int AS approved FROM hosts`),
    ]);
    return { month, total: total!.n as number, page: s.page, counts, hosts };
  }

  /** Makes an existing app user a host without an application. */
  @Post() @Perm('hosts.manage', { confirm: true })
  create(@Admin() a: AdminCtx, @Body({ schema: createHost }) b: z.output<typeof createHost>) {
    return this.db.tx(async (tx) => {
      const id = await this.hosts.userByPublicId(tx, b.publicId);
      await this.hosts.lockAdult(tx, id);
      const h = await tx.one('SELECT status FROM hosts WHERE user_id = $1', [id]);
      if (h && !['applied', 'rejected'].includes(h.status)) throw conflict('already_host', 'This person is already a host.');
      await tx.query(`INSERT INTO hosts (user_id, status, approved_at, target_minutes, target_earnings, decided_by, decision_reason) VALUES ($1,'approved',now(),$2,$3,$4,$5)
        ON CONFLICT (user_id) DO UPDATE SET status = 'approved', approved_at = now(), target_minutes = $2, target_earnings = $3, decided_by = $4, decision_reason = $5`, [id, b.targetMinutes, b.targetEarnings, a.id, b.reason]);
      await notify(tx, id, 'host_approved', 'You are now a Mehfil Live host');
      await audit(tx, a, 'host.create', { type: 'user', id }, { targetMinutes: b.targetMinutes, targetEarnings: b.targetEarnings }, b.reason);
      return { userId: id };
    });
  }

  @Get(':id') @Perm('hosts.read')
  async detail(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Query({ schema: byMonth }) q: z.output<typeof byMonth>) {
    const month = this.hosts.month(q.month);
    const h = await this.db.one(
      `SELECT h.user_id AS "userId", ${PERSON}, u.verified_at IS NOT NULL AS verified, ${BLOCKED} AS blocked, h.status, h.about, h.decision_reason AS "reason", d.name AS "decidedBy", h.applied_at AS "appliedAt", h.approved_at AS "approvedAt",
         h.target_minutes AS "targetMinutes", h.target_earnings AS "targetEarnings", m.agency_id AS "agencyId", m.role AS "agencyRole", a.name AS "agencyName", p.birth_date IS NOT NULL AS "ageKnown"
       FROM hosts h JOIN users u ON u.id = h.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN agency_members m ON m.user_id = u.id LEFT JOIN agencies a ON a.id = m.agency_id LEFT JOIN admin_accounts d ON d.id = h.decided_by
       WHERE h.user_id = $1`, [id]);
    if (!h) throw notFound('Host');
    const [report, agencies, withdrawals] = await Promise.all([
      h.approvedAt ? this.hosts.hostReport(id, month) : null,
      this.db.query(`SELECT a.name, x.role, x.joined_at AS "joinedAt", x.left_at AS "leftAt" FROM agency_membership_history x JOIN agencies a ON a.id = x.agency_id WHERE x.user_id = $1 ORDER BY x.id DESC LIMIT 20`, [id]),
      a.permissions.includes('withdrawals.read') ? withdrawalsOf(this.db, id) : null,
    ]);
    return { ...h, report, agencies, withdrawals };
  }

  @Post(':id/decision') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async decide(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: decision }) b: z.output<typeof decision>) {
    await this.db.tx(async (tx) => {
      if (b.action === 'approve' || b.action === 'reactivate') await this.hosts.lockAdult(tx, id); else await this.hosts.lockUser(tx, id);
      const h = await tx.one('SELECT status FROM hosts WHERE user_id = $1', [id]);
      if (!h) throw notFound('Host');
      const to = step(b.action, h.status);
      await tx.query(`UPDATE hosts SET status = $2, decided_by = $3, decision_reason = $4, approved_at = CASE WHEN $2 = 'approved' THEN coalesce(approved_at, now()) ELSE approved_at END WHERE user_id = $1`, [id, to, a.id, b.reason]);
      if (b.action === 'approve') {
        // A new host starts with a target to work towards. It changes no pay.
        const d = await readDefaults(tx);
        await tx.query('UPDATE hosts SET target_minutes = $2, target_earnings = $3 WHERE user_id = $1 AND target_minutes = 0 AND target_earnings = 0', [id, d.targetMinutes, d.targetEarnings]);
      }
      await notify(tx, id, `host_${to}`, `Your host account is ${DONE[b.action]}`, b.action === 'reject' || b.action === 'suspend' ? b.reason : '');
      await audit(tx, a, `host.${b.action}`, { type: 'user', id }, { from: h.status, to }, b.reason);
    });
  }

  @Put(':id/targets') @Perm('hosts.manage') @HttpCode(204)
  async targets(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: targetBody }) b: z.output<typeof targetBody>) {
    await this.db.tx(async (tx) => {
      const h = await tx.one('SELECT target_minutes, target_earnings FROM hosts WHERE user_id = $1 FOR UPDATE', [id]);
      if (!h) throw notFound('Host');
      await tx.query('UPDATE hosts SET target_minutes = $2, target_earnings = $3 WHERE user_id = $1', [id, b.targetMinutes, b.targetEarnings]);
      await audit(tx, a, 'host.targets', { type: 'user', id }, { from: h, targetMinutes: b.targetMinutes, targetEarnings: b.targetEarnings }, b.reason);
    });
  }

  /** Puts a person in an agency as host or manager, moves them, or takes them out (`agencyId: null`). */
  @Put(':id/agency') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async agency(@Admin() a: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: membership }) b: z.output<typeof membership>) {
    await this.db.tx(async (tx) => {
      await this.hosts.lockUser(tx, id);
      const before = await tx.one('SELECT agency_id AS "agencyId", role FROM agency_members WHERE user_id = $1', [id]);
      if (b.agencyId) {
        const name = await this.hosts.join(tx, id, b.agencyId, b.role, true);
        await notify(tx, id, 'agency_joined', `You are now in ${name}`);
      } else {
        await this.hosts.leave(tx, id);
        await notify(tx, id, 'agency_removed', 'You are no longer in an agency');
      }
      await audit(tx, a, 'host.agency', { type: 'user', id }, { from: before ?? null, to: b.agencyId, role: b.agencyId ? b.role : null }, b.reason);
    });
  }
}

const withdrawalsOf = (db: Db, userId: string) =>
  db.query(`SELECT id, channel, earnings, usd_cents AS "usdCents", status, created_at AS "createdAt" FROM withdrawals WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [userId]);

@ApiTags('Admin: agencies')
@Controller('v1/admin/agencies')
export class AdminAgenciesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Hosts) private readonly hosts: Hosts) {}

  @Get() @Perm('hosts.read')
  async list(@Query({ schema: list.omit({ agencyId: true }) }) s: Omit<z.output<typeof list>, 'agencyId'>) {
    const month = this.hosts.month(s.month);
    const from = `FROM agencies a JOIN users u ON u.id = a.owner_id JOIN profiles p ON p.user_id = u.id`;
    const where = (n: number) => `($${n} = '' OR a.code = upper($${n}) OR u.public_id::text = $${n} OR a.name::text ILIKE $${n + 1} OR p.display_name ILIKE $${n + 1}) AND ($${n + 2}::text IS NULL OR a.status = $${n + 2})`;
    const args = [s.q, like(s.q), s.status ?? null];
    const [agencies, total, counts] = await Promise.all([
      this.db.query(
        `WITH stats AS (SELECT x.*, CASE WHEN a.status = 'approved' THEN rank() OVER (PARTITION BY a.status = 'approved' ORDER BY x.gift_earnings DESC)::int END AS rank FROM (${AGENCY_MONTH}) x JOIN agencies a ON a.id = x.agency_id)
         SELECT a.id, a.code, a.name, a.status, a.applied_at AS "appliedAt", a.owner_id AS "ownerId", ${PERSON}, (SELECT count(*)::int FROM agency_members m WHERE m.agency_id = a.id AND m.role = 'host') AS hosts,
           coalesce(x.gift_earnings, 0) AS "giftEarnings", x.commission_bps AS "commissionBps", x.monthly_target AS "monthlyTarget", x.target_required AS "targetRequired", coalesce(x.commission, 0) AS commission, coalesce(x.host_bonus, 0) AS "hostBonus", x.rank
         ${from} LEFT JOIN stats x ON x.agency_id = a.id WHERE ${where(2)}
         ORDER BY a.status = 'applied' DESC, x.gift_earnings DESC NULLS LAST, a.applied_at DESC, a.id LIMIT $5 OFFSET $6`, [firstDay(month), ...args, s.limit, (s.page - 1) * s.limit]),
      this.db.one(`SELECT count(*)::int AS n ${from} WHERE ${where(1)}`, args),
      this.db.one(`SELECT count(*) FILTER (WHERE status = 'applied')::int AS applied, count(*) FILTER (WHERE status = 'approved')::int AS approved FROM agencies`),
    ]);
    return { month, total: total!.n as number, page: s.page, counts, agencies };
  }

  @Get(':id') @Perm('hosts.read')
  async detail(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Query({ schema: byMonth }) q: z.output<typeof byMonth>) {
    const month = this.hosts.month(q.month);
    const a = await this.db.one(
      `SELECT a.id, a.code, a.name, a.status, a.contact, a.decision_reason AS "reason", d.name AS "decidedBy", a.applied_at AS "appliedAt", a.approved_at AS "approvedAt", a.owner_id AS "ownerId", ${PERSON}, ${BLOCKED} AS blocked
       FROM agencies a JOIN users u ON u.id = a.owner_id JOIN profiles p ON p.user_id = u.id LEFT JOIN admin_accounts d ON d.id = a.decided_by WHERE a.id = $1`, [id]);
    if (!a) throw notFound('Agency');
    const [report, history, withdrawals, plan] = await Promise.all([
      a.approvedAt ? this.hosts.agencyReport(id, month) : null,
      this.db.query(`SELECT to_char(t.effective_from, 'YYYY-MM') AS "from", t.commission_bps AS "commissionBps", t.monthly_target AS "monthlyTarget", t.target_required AS "targetRequired", t.set_at AS "setAt", d.name AS "setBy"
        FROM agency_terms t LEFT JOIN admin_accounts d ON d.id = t.set_by WHERE t.agency_id = $1 ORDER BY t.effective_from DESC LIMIT 24`, [id]),
      me.permissions.includes('withdrawals.read') ? withdrawalsOf(this.db, a.ownerId) : null, this.hosts.plan(id, month),
    ]);
    return { ...a, plan, report, terms: history, withdrawals };
  }

  private setTerms(tx: Sql, agencyId: string, month: string, t: Terms, by: string) {
    return tx.query(`INSERT INTO agency_terms (agency_id, effective_from, commission_bps, monthly_target, target_required, set_by) VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (agency_id, effective_from) DO UPDATE SET commission_bps = $3, monthly_target = $4, target_required = $5, set_by = $6, set_at = now()`, [agencyId, firstDay(month), t.commissionBps, t.monthlyTarget, t.targetRequired, by]);
  }
  /** Makes `userId` the owner member. The person must be an adult and in no agency (or already in this one). */
  private async seatOwner(tx: Sql, agencyId: string, userId: string) {
    await this.hosts.lockAdult(tx, userId);
    const m = await tx.one('SELECT agency_id FROM agency_members WHERE user_id = $1', [userId]);
    if (m && m.agency_id !== agencyId) throw conflict('already_in_agency', 'This person is already in another agency.');
    await tx.query(`DELETE FROM agency_members WHERE agency_id = $1 AND role = 'owner' AND user_id <> $2`, [agencyId, userId]);
    await tx.query(`INSERT INTO agency_members (user_id, agency_id, role) VALUES ($1, $2, 'owner') ON CONFLICT (user_id) DO UPDATE SET role = 'owner'`, [userId, agencyId]);
    await tx.query(`UPDATE agency_requests SET status = 'cancelled', decided_at = now() WHERE user_id = $1 AND status = 'pending'`, [userId]);
  }
  private async clear<R>(fn: () => Promise<R>): Promise<R> {
    try { return await fn(); } catch (e) {
      if (isDuplicate(e, 'agencies_name_key')) throw conflict('name_taken', 'An agency with this name exists.');
      if (isDuplicate(e, 'agencies_code_key')) throw conflict('code_taken', 'Another agency has this ID.');
      if (isDuplicate(e, 'agencies_one_per_owner')) throw conflict('owner_has_agency', 'This person already has an agency or an application.');
      throw e;
    }
  }
  private code = async (tx: Sql, wanted?: string): Promise<string> => wanted ?? (await tx.one(`SELECT 'AG' || nextval('agency_code_seq') AS code`))!.code;

  @Post() @Perm('hosts.manage', { confirm: true })
  create(@Admin() me: AdminCtx, @Body({ schema: createAgency }) b: z.output<typeof createAgency>) {
    return this.clear(() => this.db.tx(async (tx) => {
      const owner = await this.hosts.userByPublicId(tx, b.ownerPublicId), code = await this.code(tx, b.code);
      await this.hosts.lockAdult(tx, owner);
      const { id } = (await tx.one(`INSERT INTO agencies (name, code, contact, owner_id, status, approved_at, decided_by, decision_reason) VALUES ($1,$2,$3,$4,'approved',now(),$5,$6) RETURNING id`, [b.name, code, b.contact, owner, me.id, b.reason]))!;
      await this.seatOwner(tx, id, owner);
      await this.setTerms(tx, id, currentMonth(), b.terms, me.id);
      await notify(tx, owner, 'agency_approved', `${b.name} is approved`, `Agency ID: ${code}`);
      await audit(tx, me, 'agency.create', { type: 'agency', id }, { name: b.name, code, owner, terms: b.terms }, b.reason);
      return { id: id as string, code };
    }));
  }

  /** Approval without terms uses the starting commission and target of the settings. */
  @Post(':id/decision') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async decide(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: agencyDecision }) b: z.output<typeof agencyDecision>) {
    await this.clear(() => this.db.tx(async (tx) => {
      const a = await tx.one('SELECT name, owner_id, status, code FROM agencies WHERE id = $1 FOR UPDATE', [id]);
      if (!a) throw notFound('Agency');
      const to = step(b.action, a.status);
      let code = a.code, terms = b.terms;
      if (b.action === 'approve') {
        await this.seatOwner(tx, id, a.owner_id);
        if (!terms) { const d = await readDefaults(tx); terms = { commissionBps: d.commissionBps, monthlyTarget: d.agencyTarget, targetRequired: false }; }
        await this.setTerms(tx, id, currentMonth(), terms, me.id);
        code = await this.code(tx, b.code ?? a.code ?? undefined);
      } else if (b.action === 'reactivate' && await tx.one(`SELECT 1 FROM users WHERE id = $1 AND status = 'deleted'`, [a.owner_id])) throw conflict('owner_deleted', 'Assign a new owner first.');
      await tx.query(`UPDATE agencies SET status = $2, code = $3, decided_by = $4, decision_reason = $5, approved_at = CASE WHEN $2 = 'approved' THEN coalesce(approved_at, now()) ELSE approved_at END WHERE id = $1`, [id, to, code, me.id, b.reason]);
      await notify(tx, a.owner_id, `agency_${to}`, `${a.name} is ${DONE[b.action]}`, b.action === 'approve' ? `Agency ID: ${code}` : b.action === 'reactivate' ? '' : b.reason);
      await audit(tx, me, `agency.${b.action}`, { type: 'agency', id }, { from: a.status, to, code, terms: b.action === 'approve' ? terms : null }, b.reason);
    }));
  }

  /** Name, agency ID or owner. The old owner leaves the agency. */
  @Put(':id') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async edit(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: agencyEdit }) b: z.output<typeof agencyEdit>) {
    await this.clear(() => this.db.tx(async (tx) => {
      const a = await tx.one('SELECT name, code, owner_id, approved_at FROM agencies WHERE id = $1 FOR UPDATE', [id]);
      if (!a) throw notFound('Agency');
      if (!a.approved_at) throw conflict('not_approved', 'Decide the application first.');
      const owner = b.ownerPublicId ? await this.hosts.userByPublicId(tx, b.ownerPublicId) : a.owner_id;
      if (owner !== a.owner_id) await this.seatOwner(tx, id, owner);
      await tx.query('UPDATE agencies SET name = $2, code = $3, owner_id = $4 WHERE id = $1', [id, b.name ?? a.name, b.code ?? a.code, owner]);
      if (owner !== a.owner_id) await notify(tx, owner, 'agency_owner', `You now own ${b.name ?? a.name}`);
      await audit(tx, me, 'agency.edit', { type: 'agency', id }, { from: a, to: { name: b.name, code: b.code, owner } }, b.reason);
    }));
  }

  /** Commission and target from a month on. Months before it keep their own. */
  @Put(':id/terms') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async terms(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: termsBody }) b: z.output<typeof termsBody>) {
    notPast(b.from);
    await this.db.tx(async (tx) => {
      const a = await tx.one('SELECT owner_id, name, approved_at FROM agencies WHERE id = $1 FOR UPDATE', [id]);
      if (!a) throw notFound('Agency');
      if (!a.approved_at) throw conflict('not_approved', 'Decide the application first.');
      await this.setTerms(tx, id, b.from, b.terms, me.id);
      await notify(tx, a.owner_id, 'agency_terms', `New commission and target for ${a.name}`, `From ${b.from}: ${b.terms.commissionBps / 100}%`);
      await audit(tx, me, 'agency.terms', { type: 'agency', id }, { from: b.from, ...b.terms }, b.reason);
    });
  }
}

@ApiTags('Admin: host pay rules')
@Controller('v1/admin/host-pay-rules')
export class HostPayRulesController {
  constructor(@Inject(Db) private readonly db: Db, @Inject(Hosts) private readonly hosts: Hosts) {}

  /** A host earns the highest reward whose conditions are both met: one for the calendar month, one for each week and one for each day. */
  @Get() @Perm('hosts.read')
  async list() {
    return {
      earningsPerUsd: await this.hosts.usdRate(), month: currentMonth(), defaults: await readDefaults(this.db),
      rules: await this.db.query(
        `SELECT r.id, r.name, r.period, r.description, r.min_minutes AS "minMinutes", r.min_gift_earnings AS "minGiftEarnings", r.reward_earnings AS "rewardEarnings", to_char(r.effective_from, 'YYYY-MM') AS "from", to_char(r.effective_until, 'YYYY-MM') AS "until",
           d.name AS "createdBy", r.created_at AS "createdAt" FROM compensation_rules r LEFT JOIN admin_accounts d ON d.id = r.created_by ORDER BY array_position(ARRAY['day','week','month'], r.period), r.reward_earnings, r.created_at`),
    };
  }
  @Post() @Perm('hosts.manage', { confirm: true })
  create(@Admin() me: AdminCtx, @Body({ schema: rule }) b: z.output<typeof rule>) {
    notPast(b.from);
    return this.db.tx(async (tx) => {
      const { id } = (await tx.one(`INSERT INTO compensation_rules (name, description, min_minutes, min_gift_earnings, reward_earnings, effective_from, created_by, period) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [b.name, b.description, b.minMinutes, b.minGiftEarnings, b.rewardEarnings, firstDay(b.from), me.id, b.period]))!;
      await audit(tx, me, 'host_pay_rule.create', { type: 'host_pay_rule', id }, b, b.reason);
      return { id: id as string };
    });
  }
  /** What a newly approved host or agency starts with. Those already approved keep their own numbers. */
  @Put('defaults') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async defaults(@Admin() me: AdminCtx, @Body({ schema: defaultsBody }) { reason, ...b }: z.output<typeof defaultsBody>) {
    await this.db.tx(async (tx) => {
      const before = await readDefaults(tx, 'FOR UPDATE');
      for (const k of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) await tx.query('UPDATE app_settings SET value = $2::jsonb, updated_by = $3, updated_at = now() WHERE key = $1 AND value <> $2::jsonb', [DEFAULTS[k], JSON.stringify(b[k]), me.id]);
      await audit(tx, me, 'host_pay.defaults', { type: 'setting', id: 'host_pay_defaults' }, { before, after: b }, reason);
    });
  }
  /** `until` is the first month without the rule. To change a rule, end it and create another. */
  @Post(':id/end') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async end(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: endRule }) b: z.output<typeof endRule>) {
    notPast(b.until);
    await this.db.tx(async (tx) => {
      const r = await tx.one(`SELECT to_char(effective_from, 'YYYY-MM') AS "from", to_char(effective_until, 'YYYY-MM') AS "until" FROM compensation_rules WHERE id = $1 FOR UPDATE`, [id]);
      if (!r) throw notFound('Rule');
      if (r.until && r.until <= currentMonth()) throw conflict('already_ended', 'This rule has already ended.');
      const until = b.until < r.from ? r.from : b.until;
      await tx.query('UPDATE compensation_rules SET effective_until = $2 WHERE id = $1', [id, firstDay(until)]);
      await audit(tx, me, 'host_pay_rule.end', { type: 'host_pay_rule', id }, { before: r, until }, b.reason);
    });
  }
}
