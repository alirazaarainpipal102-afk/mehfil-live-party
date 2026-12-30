import { Inject, Injectable } from '@nestjs/common';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { currentMonth, dayInMonth, firstDay, inMonth, ruleInMonth } from './month.js';
import { notify as send } from '../notifications/notify.js';

/** One host's month. $1 is the first day of the month. Used for screens and for payment, so they cannot differ. */
export const HOST_MONTH = `
  SELECT h.user_id AS host_id, coalesce(d.minutes, 0)::int AS minutes, coalesce(d.days, 0)::int AS days, coalesce(g.earnings, 0) AS gift_earnings, coalesce(g.gifts, 0) AS gifts,
    w.id AS rule_id, w.name AS rule_name, coalesce(w.reward_earnings, 0) AS reward
  FROM hosts h
  LEFT JOIN (SELECT host_id, div(sum(seconds), 60) AS minutes, count(*) FILTER (WHERE seconds >= 60) AS days FROM host_days WHERE ${dayInMonth('day', '$1')} GROUP BY 1) d ON d.host_id = h.user_id
  LEFT JOIN (SELECT host_id, sum(earnings) AS earnings, count(*) AS gifts FROM host_gifts WHERE ${inMonth('created_at', '$1')} GROUP BY 1) g ON g.host_id = h.user_id
  LEFT JOIN LATERAL (SELECT r.id, r.name, r.reward_earnings FROM compensation_rules r
    WHERE ${ruleInMonth('$1')} AND coalesce(d.minutes, 0) >= r.min_minutes AND coalesce(g.earnings, 0) >= r.min_gift_earnings
    ORDER BY r.reward_earnings DESC, r.id LIMIT 1) w ON true
  WHERE h.approved_at IS NOT NULL`;

/** One agency's month, counting each host only for the time inside the agency. $1 is the first day of the month. */
export const AGENCY_MONTH = `
  SELECT a.id AS agency_id, coalesce(g.earnings, 0) AS gift_earnings, coalesce(g.hosts, 0)::int AS earning_hosts,
    coalesce(t.commission_bps, 0) AS commission_bps, coalesce(t.monthly_target, 0) AS monthly_target, coalesce(t.target_required, false) AS target_required,
    CASE WHEN t.target_required AND coalesce(g.earnings, 0) < t.monthly_target THEN 0 ELSE coalesce(div(g.earnings * t.commission_bps, 10000), 0) END AS commission
  FROM agencies a
  LEFT JOIN (SELECT agency_id, sum(earnings) AS earnings, count(DISTINCT host_id) AS hosts FROM host_gifts WHERE agency_id IS NOT NULL AND ${inMonth('created_at', '$1')} GROUP BY 1) g ON g.agency_id = a.id
  LEFT JOIN LATERAL (SELECT * FROM agency_terms t WHERE t.agency_id = a.id AND t.effective_from <= $1::date ORDER BY t.effective_from DESC LIMIT 1) t ON true
  WHERE a.approved_at IS NOT NULL`;

export const RULE = `r.id, r.name, r.description, r.min_minutes AS "minMinutes", r.min_gift_earnings AS "minGiftEarnings", r.reward_earnings AS "rewardEarnings",
  to_char(r.effective_from, 'YYYY-MM') AS "from", to_char(r.effective_until, 'YYYY-MM') AS "until"`;
export const PERSON = `u.public_id AS "publicId", u.username, p.display_name AS "displayName", p.photo_url AS "photoUrl"`;

/** Urdu titles, and bodies where the English one is a fixed sentence. Other bodies are reasons, numbers and names, and stay as they are. */
const URDU: Record<string, [title: string, body?: string]> = {
  agency_request: ['ایک ہوسٹ آپ کی ایجنسی میں شامل ہونا چاہتا ہے'], agency_joined: ['ایجنسی کی رکنیت شروع ہو گئی'], agency_left: ['ایک ہوسٹ نے آپ کی ایجنسی چھوڑ دی'],
  agency_invitation: ['ایک ایجنسی نے آپ کو بلایا ہے', 'قبول یا رد کرنے کے لیے اپنا ہوسٹ ڈیش بورڈ کھولیں۔'], agency_declined: ['ایجنسی نے آپ کی درخواست قبول نہیں کی'], agency_accepted: ['آپ ایجنسی میں شامل ہو گئے'],
  agency_removed: ['آپ اب ایجنسی میں نہیں ہیں'], agency_approved: ['آپ کی ایجنسی منظور ہو گئی'], agency_rejected: ['آپ کی ایجنسی منظور نہیں ہوئی'], agency_suspended: ['آپ کی ایجنسی معطل ہے'],
  agency_owner: ['آپ اب ایک ایجنسی کے مالک ہیں'], agency_terms: ['آپ کی ایجنسی کا نیا کمیشن اور ہدف'], agency_paid: ['ایجنسی کا کمیشن ادا ہو گیا'],
  host_approved: ['آپ اب محفل لائیو کے ہوسٹ ہیں'], host_rejected: ['آپ کی ہوسٹ درخواست منظور نہیں ہوئی'], host_suspended: ['آپ کا ہوسٹ اکاؤنٹ معطل ہے'], host_paid: ['آپ کا ہوسٹ انعام ادا ہو گیا'],
};
export const notify = (tx: Sql, userId: string, code: string, title: string, body = '', data: Record<string, string | number> = {}) =>
  send(tx, userId, 'partner', { en: { title, body }, ur: { title: URDU[code]?.[0] ?? title, body: URDU[code]?.[1] ?? body } }, { code, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, `${v}`])) });

@Injectable()
export class Hosts {
  constructor(@Inject(Db) private readonly db: Db) {}

  /** Serialises everything that changes one person's host or agency standing. */
  async lockUser(tx: Sql, userId: string) {
    const u = await tx.one(`SELECT u.status, p.birth_date > (now() AT TIME ZONE 'Asia/Karachi')::date - interval '18 years' AS minor FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1 FOR UPDATE OF u`, [userId]);
    if (!u || u.status === 'deleted') throw notFound('User');
    return u as { status: string; minor: boolean | null };
  }
  async lockAdult(tx: Sql, userId: string) {
    if ((await this.lockUser(tx, userId)).minor) throw forbidden('adults_only', 'Hosts and agency owners must be 18 or older.');
  }
  async userByPublicId(tx: Sql, publicId: number): Promise<string> {
    const u = await tx.one(`SELECT id FROM users WHERE public_id = $1 AND status <> 'deleted'`, [publicId]);
    if (!u) throw notFound('User');
    return u.id;
  }

  /** Puts a person in an agency. Call lockUser first. `move` lets an administrator take them out of another one. */
  async join(tx: Sql, userId: string, agencyId: string, role: 'host' | 'manager', move = false) {
    const a = await tx.one('SELECT status, name FROM agencies WHERE id = $1 FOR SHARE', [agencyId]);
    if (!a) throw notFound('Agency');
    if (a.status !== 'approved') throw conflict('agency_not_active', 'This agency is not active.');
    if (role === 'host' && !await tx.one(`SELECT 1 FROM hosts WHERE user_id = $1 AND status = 'approved'`, [userId])) throw conflict('not_a_host', 'This person is not an approved host.');
    const now = await tx.one('SELECT agency_id, role FROM agency_members WHERE user_id = $1', [userId]);
    if (now?.role === 'owner') throw conflict('owns_agency', 'This person owns an agency.');
    if (now && !move) throw conflict('already_in_agency', 'This person is already in an agency.');
    await tx.query(`INSERT INTO agency_members (user_id, agency_id, role) VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET agency_id = $2, role = $3, joined_at = CASE WHEN agency_members.agency_id = $2 THEN agency_members.joined_at ELSE now() END`, [userId, agencyId, role]);
    await tx.query(`UPDATE agency_requests SET status = CASE WHEN agency_id = $2 THEN 'accepted' ELSE 'cancelled' END, decided_at = now() WHERE user_id = $1 AND status = 'pending'`, [userId, agencyId]);
    return a.name as string;
  }
  async leave(tx: Sql, userId: string, agencyId?: string) {
    const m = await tx.one('SELECT agency_id, role FROM agency_members WHERE user_id = $1', [userId]);
    if (!m || (agencyId && m.agency_id !== agencyId)) throw notFound('Membership');
    if (m.role === 'owner') throw conflict('owns_agency', 'The owner cannot leave. An administrator can assign a new owner.');
    await tx.query('DELETE FROM agency_members WHERE user_id = $1', [userId]);
    return m.agency_id as string;
  }

  /** The month asked for, if it is one that has started. */
  month(m?: string) {
    const now = currentMonth();
    if (m && m > now) throw bad('future_month', 'This month has not started.');
    return m ?? now;
  }

  async usdRate(): Promise<number> { return (await this.db.one(`SELECT value::text::bigint AS n FROM app_settings WHERE key = 'earnings_per_usd'`))!.n; }
  rules(month: string) { return this.db.query(`SELECT ${RULE} FROM compensation_rules r WHERE ${ruleInMonth('$1')} ORDER BY r.reward_earnings, r.id`, [firstDay(month)]); }

  /** Everything about one host in one month, plus the last 12 months. */
  async hostReport(hostId: string, month: string) {
    const day = firstDay(month);
    const [stats, daily, history] = await Promise.all([
      this.db.one(
        `SELECT x.minutes, x.days, x.gift_earnings AS "giftEarnings", x.gifts, x.rule_id AS "ruleId", x.rule_name AS "ruleName", x.reward, x.rank, x.of
         FROM (SELECT m.*, rank() OVER (ORDER BY m.gift_earnings DESC)::int AS rank, count(*) OVER ()::int AS of FROM (${HOST_MONTH}) m JOIN hosts h ON h.user_id = m.host_id WHERE h.status = 'approved' OR h.user_id = $2) x
         WHERE x.host_id = $2`, [day, hostId]),
      this.db.query(
        `SELECT d::date AS day, coalesce((SELECT seconds / 60 FROM host_days x WHERE x.host_id = $2 AND x.day = d::date), 0)::int AS minutes,
           coalesce((SELECT sum(earnings) FROM host_gifts g WHERE g.host_id = $2 AND g.created_at >= d AT TIME ZONE 'Asia/Karachi' AND g.created_at < (d + interval '1 day') AT TIME ZONE 'Asia/Karachi'), 0) AS "giftEarnings"
         FROM generate_series($1::date::timestamp, least($1::date + interval '1 month' - interval '1 day', (now() AT TIME ZONE 'Asia/Karachi')::date), interval '1 day') d ORDER BY 1`, [day, hostId]),
      this.db.query(
        `SELECT to_char(m, 'YYYY-MM') AS month,
           coalesce((SELECT div(sum(seconds), 60) FROM host_days x WHERE x.host_id = $1 AND x.day >= m::date AND x.day < m + interval '1 month'), 0)::int AS minutes,
           coalesce((SELECT sum(earnings) FROM host_gifts g WHERE g.host_id = $1 AND g.created_at >= m AT TIME ZONE 'Asia/Karachi' AND g.created_at < (m + interval '1 month') AT TIME ZONE 'Asia/Karachi'), 0) AS "giftEarnings",
           l.amount AS reward, l.status, l.paid_at AS "paidAt", c.first_paid_at IS NOT NULL AS closed
         FROM hosts h, generate_series(greatest(date_trunc('month', h.approved_at AT TIME ZONE 'Asia/Karachi'), date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') - interval '11 months'), date_trunc('month', now() AT TIME ZONE 'Asia/Karachi'), interval '1 month') m
         LEFT JOIN payroll_months c ON c.month = m::date LEFT JOIN payroll_lines l ON l.month = m::date AND l.host_id = $1
         WHERE h.user_id = $1 AND h.approved_at IS NOT NULL ORDER BY 1 DESC`, [hostId]),
    ]);
    return { month, stats: stats ?? null, daily, history };
  }

  /** One agency's month with each host's part. Rewards that the platform pays to hosts are not shown to agencies. */
  async agencyReport(agencyId: string, month: string) {
    const day = firstDay(month);
    const [stats, members, history] = await Promise.all([
      this.db.one(
        `SELECT x.gift_earnings AS "giftEarnings", x.commission_bps AS "commissionBps", x.monthly_target AS "monthlyTarget", x.target_required AS "targetRequired", x.commission, x.rank, x.of
         FROM (SELECT m.*, rank() OVER (ORDER BY m.gift_earnings DESC)::int AS rank, count(*) OVER ()::int AS of FROM (${AGENCY_MONTH}) m JOIN agencies a ON a.id = m.agency_id WHERE a.status = 'approved' OR a.id = $2) x
         WHERE x.agency_id = $2`, [day, agencyId]),
      // Current members, and people who left but worked for the agency in this month.
      this.db.query(
        `WITH spells AS (SELECT * FROM agency_membership_history WHERE agency_id = $2 AND ${`joined_at < ($1::date + interval '1 month') AT TIME ZONE 'Asia/Karachi' AND (left_at IS NULL OR left_at >= $1::date::timestamp AT TIME ZONE 'Asia/Karachi')`}),
           who AS (SELECT user_id FROM spells UNION SELECT user_id FROM agency_members WHERE agency_id = $2),
           mins AS (SELECT host_id, div(sum(seconds), 60)::int AS minutes FROM host_days d WHERE ${dayInMonth('d.day', '$1')} AND EXISTS (SELECT 1 FROM spells s WHERE s.user_id = d.host_id AND s.role = 'host'
             AND d.day >= (s.joined_at AT TIME ZONE 'Asia/Karachi')::date AND (s.left_at IS NULL OR d.day <= (s.left_at AT TIME ZONE 'Asia/Karachi')::date)) GROUP BY 1),
           gifts AS (SELECT host_id, sum(earnings) AS earnings FROM host_gifts WHERE agency_id = $2 AND ${inMonth('created_at', '$1')} GROUP BY 1)
         SELECT u.id AS "userId", ${PERSON}, m.role, m.joined_at AS "joinedAt", m.user_id IS NOT NULL AS current, h.status AS "hostStatus",
           coalesce(mins.minutes, 0) AS minutes, coalesce(gifts.earnings, 0) AS "giftEarnings"
         FROM who JOIN users u ON u.id = who.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN agency_members m ON m.user_id = u.id AND m.agency_id = $2
           LEFT JOIN hosts h ON h.user_id = u.id LEFT JOIN mins ON mins.host_id = u.id LEFT JOIN gifts ON gifts.host_id = u.id
         ORDER BY coalesce(gifts.earnings, 0) DESC, m.role = 'owner' DESC NULLS LAST, u.public_id LIMIT 1000`, [day, agencyId]),
      this.db.query(
        `SELECT to_char(month, 'YYYY-MM') AS month, gift_earnings AS "giftEarnings", commission_bps AS "commissionBps", amount, status, paid_at AS "paidAt" FROM payroll_lines WHERE agency_id = $1 ORDER BY 1 DESC LIMIT 12`, [agencyId]),
    ]);
    return { month, stats: stats ?? null, members, history };
  }
}
