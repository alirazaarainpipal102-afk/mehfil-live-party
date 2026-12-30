import { Body, Controller, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Admin, BLOCKED, Perm, type AdminCtx } from '../common/access.js';
import { Db, type Sql } from '../common/db.js';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { AGENCY_MONTH, HOST_MONTH, notify } from '../hosts/hosts.js';
import { currentMonth, firstDay, monthKey } from '../hosts/month.js';
import { post } from '../ledger/ledger.js';
import { audit } from './audit.js';

const uuid = z.uuid();
const reason = z.string().trim().min(5).max(500);
const reasonBody = z.object({ reason }).strict();
const holdBody = z.object({ hold: z.boolean(), reason }).strict();
const payBody = z.object({ /** The total the administrator saw. Payment is refused if it is different now. */ expectedTotal: z.number().int().positive(), reason }).strict();

/** Who receives a line, and why it may not be paid now. */
const PAYEE = `payroll_lines l LEFT JOIN hosts h ON h.user_id = l.host_id LEFT JOIN agencies a ON a.id = l.agency_id JOIN users u ON u.id = coalesce(h.user_id, a.owner_id) JOIN profiles p ON p.user_id = u.id`;
const STOPPED = `(${BLOCKED} OR coalesce(h.status, a.status) <> 'approved')`;

@ApiTags('Admin: host and agency payments')
@Controller('v1/admin/payroll')
export class PayrollController {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Finished months, newest first, with what was prepared and paid. */
  @Get() @Perm('hosts.read')
  months() {
    return this.db.query(
      `SELECT to_char(m, 'YYYY-MM') AS month, c.prepared_at AS "preparedAt", c.first_paid_at AS "firstPaidAt", count(l.id)::int AS lines,
         coalesce(sum(l.amount) FILTER (WHERE l.status = 'ready'), 0) AS ready, coalesce(sum(l.amount) FILTER (WHERE l.status = 'held'), 0) AS held, coalesce(sum(l.amount) FILTER (WHERE l.status = 'paid'), 0) AS paid
       FROM generate_series(greatest((SELECT date_trunc('month', min(at) AT TIME ZONE 'Asia/Karachi') FROM (SELECT min(approved_at) AS at FROM hosts UNION ALL SELECT min(approved_at) FROM agencies) s), date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') - interval '24 months'),
         date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') - interval '1 month', interval '1 month') m
       LEFT JOIN payroll_months c ON c.month = m::date LEFT JOIN payroll_lines l ON l.month = c.month GROUP BY m, c.month ORDER BY m DESC`);
  }

  @Get(':month') @Perm('hosts.read')
  async month(@Admin() me: AdminCtx, @Param('month', { schema: monthKey }) month: string) {
    const [m, lines, threshold] = await Promise.all([
      this.db.one(`SELECT c.prepared_at AS "preparedAt", d.name AS "preparedBy", c.prepared_by AS "preparedById", c.first_paid_at AS "firstPaidAt" FROM payroll_months c JOIN admin_accounts d ON d.id = c.prepared_by WHERE c.month = $1`, [firstDay(month)]),
      this.db.query(
        `SELECT l.id, CASE WHEN l.host_id IS NULL THEN 'agency' ELSE 'host' END AS kind, l.host_id AS "hostId", l.agency_id AS "agencyId", a.name AS "agencyName", u.public_id AS "publicId", p.display_name AS "displayName",
           l.minutes, l.gift_earnings AS "giftEarnings", r.name AS "ruleName", l.commission_bps AS "commissionBps", l.monthly_target AS "monthlyTarget", l.target_required AS "targetRequired", l.hosts_count AS "hosts", l.bonus, l.days_met AS "daysMet", l.weeks_met AS "weeksMet", l.agency_bonus AS "agencyBonus",
           l.amount, l.status, l.hold_reason AS "holdReason", l.held_by IS NOT NULL AS "heldByPerson", l.paid_at AS "paidAt", d.name AS "paidBy", l.ledger_transaction_id AS "transactionId"
         FROM ${PAYEE} LEFT JOIN compensation_rules r ON r.id = l.rule_id LEFT JOIN admin_accounts d ON d.id = l.paid_by WHERE l.month = $1 ORDER BY l.amount DESC, l.id`, [firstDay(month)]),
      this.threshold(this.db),
    ]);
    const sum = (s: string) => lines.filter((l) => l.status === s).reduce((n, l) => n + l.amount, 0), totals = { ready: sum('ready'), held: sum('held'), paid: sum('paid') };
    const needsSecond = totals.ready + totals.held + totals.paid >= threshold;
    return { month, finished: month < currentMonth(), prepared: m ?? null, lines, totals, needsSecondAdmin: needsSecond, mayPay: me.permissions.includes('wallets.approve') && !(needsSecond && m?.preparedById === me.id) };
  }
  private async threshold(db: Sql): Promise<number> { return (await db.one(`SELECT value::text::bigint AS n FROM app_settings WHERE key = 'dual_approval_threshold'`))!.n; }

  /**
   * Works out every reward and commission of a finished month from the records. Can be repeated: paid lines and
   * lines a person has held stay as they are. Nothing is paid here.
   */
  @Post(':month/prepare') @Perm('hosts.manage', { confirm: true }) @HttpCode(200)
  prepare(@Admin() me: AdminCtx, @Param('month', { schema: monthKey }) month: string, @Body({ schema: reasonBody }) b: z.output<typeof reasonBody>) {
    if (month >= currentMonth()) throw conflict('month_open', 'This month has not finished.');
    const day = firstDay(month);
    return this.db.tx(async (tx) => {
      await tx.query('INSERT INTO payroll_months (month, prepared_by) VALUES ($1, $2) ON CONFLICT (month) DO UPDATE SET prepared_by = $2, prepared_at = now()', [day, me.id]);
      const held = await tx.query(`SELECT host_id, agency_id, hold_reason, held_by FROM payroll_lines WHERE month = $1 AND held_by IS NOT NULL AND status = 'held'`, [day]);
      await tx.query(`DELETE FROM payroll_lines WHERE month = $1 AND status <> 'paid'`, [day]);
      await tx.query(`INSERT INTO payroll_lines (month, host_id, minutes, gift_earnings, rule_id, bonus, days_met, weeks_met, agency_bonus, amount) SELECT $1, host_id, minutes, gift_earnings, rule_id, bonus, days_met, weeks_met, agency_bonus, reward FROM (${HOST_MONTH}) x WHERE reward > 0 ON CONFLICT DO NOTHING`, [day]);
      await tx.query(`INSERT INTO payroll_lines (month, agency_id, gift_earnings, commission_bps, monthly_target, target_required, hosts_count, agency_bonus, amount)
        SELECT $1, agency_id, gift_earnings, commission_bps, monthly_target, target_required, earning_hosts, host_bonus, net FROM (${AGENCY_MONTH}) x WHERE net > 0 ON CONFLICT DO NOTHING`, [day]);
      await tx.query(`UPDATE payroll_lines SET status = 'held', hold_reason = 'The account, host or agency is suspended or blocked.' WHERE id IN (SELECT l.id FROM ${PAYEE} WHERE l.month = $1 AND l.status = 'ready' AND ${STOPPED})`, [day]);
      for (const h of held) await tx.query(`UPDATE payroll_lines SET status = 'held', hold_reason = $4, held_by = $5 WHERE month = $1 AND status <> 'paid' AND host_id IS NOT DISTINCT FROM $2 AND agency_id IS NOT DISTINCT FROM $3`, [day, h.host_id, h.agency_id, h.hold_reason, h.held_by]);
      const t = (await tx.one(`SELECT count(*)::int AS lines, coalesce(sum(amount) FILTER (WHERE status = 'ready'), 0) AS ready FROM payroll_lines WHERE month = $1`, [day]))!;
      await audit(tx, me, 'payroll.prepare', { type: 'payroll', id: month }, t, b.reason);
      return t;
    });
  }

  /** Keeps one line out of the payment, or puts it back. */
  @Post('lines/:id/hold') @Perm('hosts.manage', { confirm: true }) @HttpCode(204)
  async hold(@Admin() me: AdminCtx, @Param('id', { schema: uuid }) id: string, @Body({ schema: holdBody }) b: z.output<typeof holdBody>) {
    await this.db.tx(async (tx) => {
      const at = await tx.one('SELECT month FROM payroll_lines WHERE id = $1', [id]);
      if (!at) throw notFound('Line');
      await tx.query('SELECT 1 FROM payroll_months WHERE month = $1 FOR UPDATE', [at.month]);
      const l = await tx.one('SELECT status, held_by, amount, host_id, agency_id FROM payroll_lines WHERE id = $1 FOR UPDATE', [id]);
      if (!l) throw notFound('Line');
      if (l.status === 'paid') throw conflict('already_paid', 'This was already paid.');
      if (b.hold === (l.status === 'held')) throw conflict('no_change', b.hold ? 'Already held.' : 'This is not held.');
      if (!b.hold && !l.held_by) throw conflict('still_blocked', 'Reactivate the host or agency, then prepare the month again.');
      await tx.query('UPDATE payroll_lines SET status = $2, hold_reason = $3, held_by = $4 WHERE id = $1', [id, b.hold ? 'held' : 'ready', b.hold ? b.reason : null, b.hold ? me.id : null]);
      await tx.query('UPDATE payroll_months SET prepared_by = $2, prepared_at = now() WHERE month = $1', [at.month, me.id]);
      await audit(tx, me, b.hold ? 'payroll.hold' : 'payroll.release', { type: 'payroll', id: at.month.slice(0, 7) }, { line: id, amount: l.amount, hostId: l.host_id, agencyId: l.agency_id }, b.reason);
    });
  }

  /**
   * Pays every ready line into Eligible Earnings. When the whole month reaches the dual-approval threshold, the
   * administrator who prepared it cannot pay it. Each line is its own ledger transaction and can be posted only
   * once, so an interrupted payment is finished by paying again.
   */
  @Post(':month/pay') @Perm('wallets.approve', { confirm: true }) @HttpCode(200)
  async pay(@Admin() me: AdminCtx, @Param('month', { schema: monthKey }) month: string, @Body({ schema: payBody }) b: z.output<typeof payBody>) {
    const day = firstDay(month);
    const lines = await this.db.tx(async (tx) => {
      const m = await tx.one('SELECT prepared_by FROM payroll_months WHERE month = $1 FOR UPDATE', [day]);
      if (!m) throw conflict('not_prepared', 'Prepare this month first.');
      const all = (await tx.one('SELECT coalesce(sum(amount), 0) AS n FROM payroll_lines WHERE month = $1', [day]))!.n;
      if (all >= await this.threshold(tx) && m.prepared_by === me.id) throw forbidden('own_request', 'A different administrator must pay this month.');
      const ready = await tx.query(`SELECT l.id, l.amount, ${STOPPED} AS stopped FROM ${PAYEE} WHERE l.month = $1 AND l.status = 'ready' ORDER BY l.id`, [day]);
      if (ready.some((l) => l.stopped)) throw conflict('prepare_again', 'A host or agency was suspended after this was prepared. Prepare the month again.');
      const total = ready.reduce((n, l) => n + l.amount, 0);
      if (total !== b.expectedTotal) throw conflict('total_changed', 'The amounts have changed. Check them again.');
      await tx.query('UPDATE payroll_months SET first_paid_at = coalesce(first_paid_at, now()) WHERE month = $1', [day]);
      await audit(tx, me, 'payroll.pay', { type: 'payroll', id: month }, { total, lines: ready.length }, b.reason);
      return ready;
    });
    let paid = 0, total = 0;
    for (const { id, amount } of lines) {
      const done = await this.db.tx(async (tx) => {
        // Prepared again meanwhile: the line has a new id. Held or suspended meanwhile: skipped.
        const l = await tx.one(`SELECT l.host_id, l.agency_id, u.id AS payee, a.name FROM ${PAYEE} WHERE l.id = $1 AND l.status = 'ready' AND NOT ${STOPPED} FOR UPDATE OF l`, [id]);
        if (!l) return false;
        const transactionId = await post(tx, {
          type: l.host_id ? 'host_reward' : 'agency_commission', reference: `payroll:${month}:${l.host_id ? 'host' : 'agency'}:${l.host_id ?? l.agency_id}`, adminId: me.id, reason: `${month}: ${b.reason}`, detail: { payrollLineId: id, month },
          entries: [{ user: l.payee, account: 'eligible_earnings', amount }, { account: 'sys_earnings_issued', amount: -amount }],
        });
        await tx.query(`UPDATE payroll_lines SET status = 'paid', paid_to = $2, paid_by = $3, paid_at = now(), ledger_transaction_id = $4 WHERE id = $1`, [id, l.payee, me.id, transactionId]);
        await notify(tx, l.payee, l.host_id ? 'host_paid' : 'agency_paid', l.host_id ? `Your host reward for ${month} is paid` : `Commission for ${l.name}, ${month}, is paid`, `${amount.toLocaleString('en')} Eligible Earnings`, { month, amount });
        return true;
      });
      if (done) { paid++; total += amount; }
    }
    return { paid, total, skipped: lines.length - paid };
  }
}
