import { Inject, Injectable } from '@nestjs/common';
import { Db, type Sql } from '../common/db.js';
import { bad, conflict, forbidden, notFound } from '../common/errors.js';
import { currentMonth, dayInMonth, firstDay, inMonth, ruleInMonth } from './month.js';
import { notify as send } from '../notifications/notify.js';

const MONTH_END = `($1::date + interval '1 month')`;
/** Work per host and Pakistan calendar day from `from` until before `to`, both SQL dates: seconds on a microphone and gift earnings. */
const WORK = (from: string, to: string) => `
  SELECT host_id, day, sum(seconds)::bigint AS seconds, sum(earnings)::bigint AS earnings FROM (
    SELECT host_id, day, seconds, 0::bigint AS earnings FROM host_days WHERE day >= ${from} AND day < ${to}
    UNION ALL SELECT host_id, (created_at AT TIME ZONE 'Asia/Karachi')::date, 0, earnings FROM host_gifts
      WHERE created_at >= (${from})::timestamp AT TIME ZONE 'Asia/Karachi' AND created_at < (${to})::timestamp AT TIME ZONE 'Asia/Karachi') w GROUP BY 1, 2`;

/** Bonuses of one month for days and weeks that met a rule. A week belongs to the month its Sunday is in, so each counts once. */
const PERIOD_BONUS = `
  SELECT host_id, sum(reward) AS bonus, count(*) FILTER (WHERE period = 'day') AS days_met, count(*) FILTER (WHERE period = 'week') AS weeks_met FROM (
    SELECT p.host_id, p.period, (SELECT max(r.reward_earnings) FROM compensation_rules r
      WHERE r.period = p.period AND ${ruleInMonth('$1')} AND p.seconds >= r.min_minutes * 60 AND p.earnings >= r.min_gift_earnings) AS reward
    FROM (SELECT w.host_id, x.period, sum(w.seconds) AS seconds, sum(w.earnings) AS earnings
      FROM (${WORK(`date_trunc('week', $1::date)::date`, MONTH_END)}) w,
        LATERAL (VALUES ('day', w.day, w.day), ('week', date_trunc('week', w.day)::date, date_trunc('week', w.day)::date + 6)) x(period, starts, ends)
      WHERE x.ends >= $1::date AND x.ends < ${MONTH_END} GROUP BY w.host_id, x.period, x.starts) p) met
  WHERE reward > 0 GROUP BY 1`;

/** Each host's work inside each agency in one month. Days count from the day of joining to the day of leaving. */
const AGENCY_HOSTS = `
  SELECT s.agency_id, s.host_id, coalesce(m.minutes, 0)::int AS minutes, coalesce(g.earnings, 0) AS earnings
  FROM (SELECT DISTINCT agency_id, user_id AS host_id FROM agency_membership_history
    WHERE role = 'host' AND joined_at < ${MONTH_END} AT TIME ZONE 'Asia/Karachi' AND (left_at IS NULL OR left_at >= $1::date::timestamp AT TIME ZONE 'Asia/Karachi')) s
  LEFT JOIN (SELECT x.agency_id, x.host_id, div(sum(x.seconds), 60) AS minutes FROM (
      SELECT DISTINCT h.agency_id, d.host_id, d.day, d.seconds FROM host_days d JOIN agency_membership_history h ON h.user_id = d.host_id AND h.role = 'host'
        AND d.day >= (h.joined_at AT TIME ZONE 'Asia/Karachi')::date AND (h.left_at IS NULL OR d.day <= (h.left_at AT TIME ZONE 'Asia/Karachi')::date)
      WHERE ${dayInMonth('d.day', '$1')}) x GROUP BY 1, 2) m ON m.agency_id = s.agency_id AND m.host_id = s.host_id
  LEFT JOIN (SELECT agency_id, host_id, sum(earnings) AS earnings FROM host_gifts WHERE agency_id IS NOT NULL AND ${inMonth('created_at', '$1')} GROUP BY 1, 2) g ON g.agency_id = s.agency_id AND g.host_id = s.host_id`;

/** Commission before the agency's own bonuses. */
const COMMISSION = `
  SELECT a.id AS agency_id, coalesce(g.earnings, 0) AS gift_earnings, coalesce(g.hosts, 0)::int AS earning_hosts,
    coalesce(t.commission_bps, 0) AS commission_bps, coalesce(t.monthly_target, 0) AS monthly_target, coalesce(t.target_required, false) AS target_required,
    CASE WHEN t.target_required AND coalesce(g.earnings, 0) < t.monthly_target THEN 0 ELSE coalesce(div(g.earnings * t.commission_bps, 10000), 0) END AS commission
  FROM agencies a
  LEFT JOIN (SELECT agency_id, sum(earnings) AS earnings, count(DISTINCT host_id) AS hosts FROM host_gifts WHERE agency_id IS NOT NULL AND ${inMonth('created_at', '$1')} GROUP BY 1) g ON g.agency_id = a.id
  LEFT JOIN LATERAL (SELECT * FROM agency_terms t WHERE t.agency_id = a.id AND t.effective_from <= $1::date ORDER BY t.effective_from DESC LIMIT 1) t ON true
  WHERE a.approved_at IS NOT NULL`;

/** What agencies give their hosts out of their own commission. Rounded down per host, so the parts never exceed the commission. */
const AGENCY_BONUS = `
  SELECT x.agency_id, x.host_id, div(div(x.earnings * c.commission_bps, 10000) * p.share_bps, 10000) AS bonus
  FROM (${AGENCY_HOSTS}) x JOIN (${COMMISSION}) c ON c.agency_id = x.agency_id AND c.commission > 0
  JOIN LATERAL (SELECT * FROM agency_host_plans p WHERE p.agency_id = x.agency_id AND p.effective_from <= $1::date ORDER BY p.effective_from DESC LIMIT 1) p ON true
  WHERE x.minutes >= p.min_minutes AND x.earnings >= p.min_gift_earnings`;

/**
 * One host's month. $1 is the first day of the month. Used for screens and for payment, so they cannot differ.
 * reward = salary (the best monthly rule) + bonus (every day and week that met a rule) + agency_bonus (from the agency's commission).
 */
export const HOST_MONTH = `
  SELECT h.user_id AS host_id, coalesce(d.minutes, 0)::int AS minutes, coalesce(d.days, 0)::int AS days, coalesce(g.earnings, 0) AS gift_earnings, coalesce(g.gifts, 0) AS gifts,
    w.id AS rule_id, w.name AS rule_name, coalesce(w.reward_earnings, 0) AS salary, coalesce(b.bonus, 0) AS bonus, coalesce(b.days_met, 0)::int AS days_met, coalesce(b.weeks_met, 0)::int AS weeks_met,
    coalesce(c.bonus, 0) AS agency_bonus, coalesce(w.reward_earnings, 0) + coalesce(b.bonus, 0) + coalesce(c.bonus, 0) AS reward
  FROM hosts h
  LEFT JOIN (SELECT host_id, div(sum(seconds), 60) AS minutes, count(*) FILTER (WHERE seconds >= 60) AS days FROM host_days WHERE ${dayInMonth('day', '$1')} GROUP BY 1) d ON d.host_id = h.user_id
  LEFT JOIN (SELECT host_id, sum(earnings) AS earnings, count(*) AS gifts FROM host_gifts WHERE ${inMonth('created_at', '$1')} GROUP BY 1) g ON g.host_id = h.user_id
  LEFT JOIN (${PERIOD_BONUS}) b ON b.host_id = h.user_id
  LEFT JOIN (SELECT host_id, sum(bonus) AS bonus FROM (${AGENCY_BONUS}) y GROUP BY 1) c ON c.host_id = h.user_id
  LEFT JOIN LATERAL (SELECT r.id, r.name, r.reward_earnings FROM compensation_rules r
    WHERE r.period = 'month' AND ${ruleInMonth('$1')} AND coalesce(d.minutes, 0) >= r.min_minutes AND coalesce(g.earnings, 0) >= r.min_gift_earnings
    ORDER BY r.reward_earnings DESC, r.id LIMIT 1) w ON true
  WHERE h.approved_at IS NOT NULL`;

/** One agency's month, counting each host only for the time inside the agency. net = commission - host_bonus. $1 is the first day of the month. */
export const AGENCY_MONTH = `
  SELECT c.*, coalesce(b.bonus, 0) AS host_bonus, c.commission - coalesce(b.bonus, 0) AS net
  FROM (${COMMISSION}) c LEFT JOIN (SELECT agency_id, sum(bonus) AS bonus FROM (${AGENCY_BONUS}) y GROUP BY 1) b ON b.agency_id = c.agency_id`;

export const RULE = `r.id, r.name, r.period, r.description, r.min_minutes AS "minMinutes", r.min_gift_earnings AS "minGiftEarnings", r.reward_earnings AS "rewardEarnings",
  to_char(r.effective_from, 'YYYY-MM') AS "from", to_char(r.effective_until, 'YYYY-MM') AS "until"`;
export const PERSON = `u.public_id AS "publicId", u.username, p.display_name AS "displayName", p.photo_url AS "photoUrl"`;

/** Urdu titles, and bodies where the English one is a fixed sentence. Other bodies are reasons, numbers and names, and stay as they are. */
const URDU: Record<string, [title: string, body?: string]> = {
  agency_request: ['ایک ہوسٹ آپ کی ایجنسی میں شامل ہونا چاہتا ہے'], agency_joined: ['ایجنسی کی رکنیت شروع ہو گئی'], agency_new_host: ['ایک ہوسٹ نے آپ کی دعوت قبول کر لی'], agency_left: ['ایک ہوسٹ نے آپ کی ایجنسی چھوڑ دی'],
  agency_invitation: ['ایک ایجنسی نے آپ کو بلایا ہے', 'قبول یا رد کرنے کے لیے اپنا ہوسٹ ڈیش بورڈ کھولیں۔'], agency_declined: ['ایجنسی نے آپ کی درخواست قبول نہیں کی'], agency_accepted: ['آپ ایجنسی میں شامل ہو گئے'],
  agency_removed: ['آپ اب ایجنسی میں نہیں ہیں'], agency_approved: ['آپ کی ایجنسی منظور ہو گئی'], agency_rejected: ['آپ کی ایجنسی منظور نہیں ہوئی'], agency_suspended: ['آپ کی ایجنسی معطل ہے'],
  agency_owner: ['آپ اب ایک ایجنسی کے مالک ہیں'], agency_terms: ['آپ کی ایجنسی کا نیا کمیشن اور ہدف'], agency_plan: ['آپ کی ایجنسی نے ہوسٹس کا نیا ہدف مقرر کیا'], host_targets: ['آپ کا ماہانہ ہدف بدل گیا'], agency_paid: ['ایجنسی کا کمیشن ادا ہو گیا'],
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
  rules(month: string) { return this.db.query(`SELECT ${RULE} FROM compensation_rules r WHERE ${ruleInMonth('$1')} ORDER BY array_position(ARRAY['day','week','month'], r.period), r.reward_earnings, r.id`, [firstDay(month)]); }

  /** Today and this week (from Monday), in Pakistan time, for each host. */
  async now(hosts: string[]) {
    const rows = await this.db.query(
      `SELECT w.host_id, div(sum(w.seconds) FILTER (WHERE w.day = t.day), 60)::int AS dm, sum(w.earnings) FILTER (WHERE w.day = t.day) AS de, div(sum(w.seconds), 60)::int AS wm, sum(w.earnings) AS we
       FROM (SELECT (now() AT TIME ZONE 'Asia/Karachi')::date AS day) t, LATERAL (${WORK(`date_trunc('week', t.day)::date`, 't.day + 1')}) w WHERE w.host_id = ANY($1) GROUP BY 1`, [hosts]);
    return new Map(hosts.map((id) => { const r = rows.find((x) => x.host_id === id); return [id, { day: { minutes: r?.dm ?? 0, giftEarnings: r?.de ?? 0 }, week: { minutes: r?.wm ?? 0, giftEarnings: r?.we ?? 0 } }] as const; }));
  }

  /** The target an agency has set for its hosts in a month. Null when it asks for nothing. */
  async plan(agencyId: string, month: string) {
    const p = await this.db.one(`SELECT to_char(effective_from, 'YYYY-MM') AS "from", min_minutes AS "minMinutes", min_gift_earnings AS "minGiftEarnings", share_bps AS "shareBps"
      FROM agency_host_plans WHERE agency_id = $1 AND effective_from <= $2 ORDER BY effective_from DESC LIMIT 1`, [agencyId, firstDay(month)]);
    return p && (p.minMinutes || p.minGiftEarnings || p.shareBps) ? p : null;
  }

  /** Everything about one host in one month, plus the last 12 months. */
  async hostReport(hostId: string, month: string) {
    const day = firstDay(month);
    const [stats, daily, history, now] = await Promise.all([
      this.db.one(
        `SELECT x.minutes, x.days, x.gift_earnings AS "giftEarnings", x.gifts, x.rule_id AS "ruleId", x.rule_name AS "ruleName", x.salary, x.bonus, x.days_met AS "daysMet", x.weeks_met AS "weeksMet", x.agency_bonus AS "agencyBonus", x.reward, x.rank, x.of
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
           l.amount AS reward, l.amount - l.bonus - l.agency_bonus AS salary, l.bonus, l.agency_bonus AS "agencyBonus", l.status, l.paid_at AS "paidAt", c.first_paid_at IS NOT NULL AS closed
         FROM hosts h, generate_series(greatest(date_trunc('month', h.approved_at AT TIME ZONE 'Asia/Karachi'), date_trunc('month', now() AT TIME ZONE 'Asia/Karachi') - interval '11 months'), date_trunc('month', now() AT TIME ZONE 'Asia/Karachi'), interval '1 month') m
         LEFT JOIN payroll_months c ON c.month = m::date LEFT JOIN payroll_lines l ON l.month = m::date AND l.host_id = $1
         WHERE h.user_id = $1 AND h.approved_at IS NOT NULL ORDER BY 1 DESC`, [hostId]),
      this.now([hostId]),
    ]);
    return { month, stats: stats ?? null, now: now.get(hostId)!, daily, history };
  }

  /** One agency's month with each host's part. Rewards that the platform pays to hosts are not shown to agencies. */
  async agencyReport(agencyId: string, month: string) {
    const day = firstDay(month);
    const [stats, members, history] = await Promise.all([
      this.db.one(
        `SELECT x.gift_earnings AS "giftEarnings", x.commission_bps AS "commissionBps", x.monthly_target AS "monthlyTarget", x.target_required AS "targetRequired", x.commission, x.host_bonus AS "hostBonus", x.net, x.rank, x.of
         FROM (SELECT m.*, rank() OVER (ORDER BY m.gift_earnings DESC)::int AS rank, count(*) OVER ()::int AS of FROM (${AGENCY_MONTH}) m JOIN agencies a ON a.id = m.agency_id WHERE a.status = 'approved' OR a.id = $2) x
         WHERE x.agency_id = $2`, [day, agencyId]),
      // Current members, and people who left but worked for the agency in this month.
      this.db.query(
        `WITH work AS (SELECT * FROM (${AGENCY_HOSTS}) x WHERE x.agency_id = $2),
           who AS (SELECT host_id AS user_id FROM work UNION SELECT user_id FROM agency_members WHERE agency_id = $2)
         SELECT u.id AS "userId", ${PERSON}, m.role, m.joined_at AS "joinedAt", m.user_id IS NOT NULL AS current, h.status AS "hostStatus", h.target_minutes AS "targetMinutes", h.target_earnings AS "targetEarnings",
           coalesce(w.minutes, 0) AS minutes, coalesce(w.earnings, 0) AS "giftEarnings", coalesce(b.bonus, 0) AS bonus
         FROM who JOIN users u ON u.id = who.user_id JOIN profiles p ON p.user_id = u.id LEFT JOIN agency_members m ON m.user_id = u.id AND m.agency_id = $2
           LEFT JOIN hosts h ON h.user_id = u.id LEFT JOIN work w ON w.host_id = u.id LEFT JOIN (${AGENCY_BONUS}) b ON b.agency_id = $2 AND b.host_id = u.id
         ORDER BY coalesce(w.earnings, 0) DESC, m.role = 'owner' DESC NULLS LAST, u.public_id LIMIT 1000`, [day, agencyId]),
      this.db.query(
        `SELECT to_char(month, 'YYYY-MM') AS month, gift_earnings AS "giftEarnings", commission_bps AS "commissionBps", amount, agency_bonus AS "hostBonus", status, paid_at AS "paidAt" FROM payroll_lines WHERE agency_id = $1 ORDER BY 1 DESC LIMIT 12`, [agencyId]),
    ]);
    // Today and this week only for those who are hosts of this agency now.
    const now = await this.now(members.filter((m) => m.role === 'host').map((m) => m.userId as string));
    return { month, stats: stats ?? null, members: members.map((m) => ({ ...m, now: now.get(m.userId) ?? null })), history };
  }
}
