import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { currentMonth, nextMonth } from '../src/hosts/month.js';
import { post } from '../src/ledger/ledger.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>> & { publicId: number };
let boss: A, boss2: A, agent: A, finance: A, moderator: A, fan: U, giftId: string, roomId: string;
const THIS = currentMonth(), LAST = (() => { const [y, m] = THIS.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();
const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const me = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1/me${url}`, { token: u.accessToken, body });
const reason = 'automated test';
const ok = (r: { status: number; body: any }) => { assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const code = (r: { status: number; body: any }) => r.body?.error?.code;
// The sign-in limit per address is not what these tests are about.
const person = async (): Promise<U> => { await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1'); const u = await newUser(t); return { ...u, publicId: (await t.db.one('SELECT public_id AS n FROM users WHERE id = $1', [u.userId]))!.n }; };
const earnings = async (u: U) => (await me(u, 'GET', '/wallet')).body.eligibleEarnings as number;

/** Approved host whose work began well before last month. */
async function host(o: { agencyId?: string; since?: string } = {}) {
  const u = await person();
  ok(await as(agent, 'POST', '/hosts', { publicId: u.publicId, targetMinutes: 600, targetEarnings: 1000, reason }));
  await t.owner.query(`UPDATE hosts SET approved_at = '2026-01-01' WHERE user_id = $1`, [u.userId]);
  if (o.agencyId) {
    ok(await as(agent, 'PUT', `/hosts/${u.userId}/agency`, { agencyId: o.agencyId, reason }));
    await t.owner.query('UPDATE agency_membership_history SET joined_at = $2 WHERE user_id = $1', [u.userId, o.since ?? '2026-01-01']);
  }
  return u;
}
let n = 0;
async function agency(terms: { commissionBps: number; monthlyTarget?: number; targetRequired?: boolean }) {
  const owner = await person();
  const full = { monthlyTarget: 0, targetRequired: false, ...terms };
  const a = ok(await as(agent, 'POST', '/agencies', { name: `Agency ${++n}`, ownerPublicId: owner.publicId, terms: full, reason }));
  await t.owner.query(`UPDATE agencies SET approved_at = '2026-01-01' WHERE id = $1`, [a.id]);
  await t.owner.query(`UPDATE agency_terms SET effective_from = '2026-01-01' WHERE agency_id = $1`, [a.id]);
  return { ...a as { id: string; code: string }, owner };
}
/** A gift worth `amount` earnings to the receiver, at a chosen moment. */
const gift = (to: U, amount: number, at: string) => t.db.tx(async (tx) => {
  const l = await post(tx, { type: 'gift', reference: `test-gift:${++n}`, entries: [{ user: to.userId, account: 'eligible_earnings', amount }, { account: 'sys_earnings_issued', amount: -amount }] });
  return (await tx.one(`INSERT INTO gift_transactions (gift_id, sender_id, receiver_id, quantity, unit_coins, total_coins, receiver_earnings, ledger_transaction_id, created_at) VALUES ($1,$2,$3,1,$4,$4,$4,$5,$6) RETURNING id`, [giftId, fan.userId, to.userId, amount, l, at]))!.id as string;
});
const onMic = (u: U, from: string, to: string) => t.db.query('INSERT INTO mic_sessions (room_id, user_id, started_at, ended_at) VALUES ($1,$2,$3,$4)', [roomId, u.userId, from, to]);
const minutes = (u: U, day: string, m: number) => onMic(u, `${day}T00:00:00+05:00`, new Date(Date.parse(`${day}T00:00:00+05:00`) + m * 60_000).toISOString());
const mid = `${LAST}-15T12:00:00+05:00`;
const rule = (o: object) => as(agent, 'POST', '/host-pay-rules', { name: 'Rule', minMinutes: 0, minGiftEarnings: 0, rewardEarnings: 1, from: THIS, reason, ...o });
/** Rules can only be created from the current month on; tests move one back to cover last month. */
const oldRule = async (o: object) => { const { id } = ok(await rule(o)); await t.owner.query(`UPDATE compensation_rules SET effective_from = '2026-01-01' WHERE id = $1`, [id]); return id as string; };
const payroll = async () => ok(await as(boss, 'GET', `/payroll/${LAST}`));
const line = (p: any, id: string) => p.lines.find((l: any) => l.hostId === id || l.agencyId === id);

before(async () => {
  t = await setup();
  [boss, boss2, agent, finance, moderator] = [await newAdmin(t, ['super_admin']), await newAdmin(t, ['super_admin']), await newAdmin(t, ['agency_admin']), await newAdmin(t, ['finance_admin']), await newAdmin(t, ['moderator'])];
  fan = await person();
  giftId = (await t.db.one(`SELECT id FROM gifts WHERE code = 'rose'`))!.id;
  roomId = (await t.db.one(`INSERT INTO rooms (title, owner_id) VALUES ('Test room', $1) RETURNING id`, [fan.userId]))!.id;
});
after(() => t.close());

test('starting rules, commission and targets exist, can be changed, and always ask for gifts', async () => {
  const d = ok(await as(agent, 'GET', '/host-pay-rules'));
  assert.deepEqual(d.rules.map((r: any) => [r.period, r.name]), [['day', 'Daily 1'], ['day', 'Daily 2'], ['week', 'Weekly 1'], ['week', 'Weekly 2'], ['month', 'Starter'], ['month', 'Bronze'], ['month', 'Silver'], ['month', 'Gold'], ['month', 'Diamond']]);
  for (const r of d.rules) assert.ok(r.minMinutes > 0 && r.rewardEarnings <= r.minGiftEarnings / 5, r.name);
  assert.deepEqual(d.defaults, { commissionBps: 1000, agencyTarget: 20_000_000, targetMinutes: 2400, targetEarnings: 10_000_000 });

  const u = await person();
  ok(await me(u, 'POST', '/agency/apply', { name: 'No Numbers', contact: 'whatsapp', adult: true }));
  const { id } = (await t.db.one('SELECT id FROM agencies WHERE owner_id = $1', [u.userId]))!;
  ok(await as(agent, 'POST', `/agencies/${id}/decision`, { action: 'reject', reason: 'not enough detail' }));
  assert.equal(ok(await me(u, 'GET', '/agency')).agency.reason, 'not enough detail');
  // A rejected person may apply again, with the same name.
  ok(await me(u, 'POST', '/agency/apply', { name: 'No Numbers', contact: 'whatsapp', adult: true }));
  assert.equal(code(await me(u, 'POST', '/agency/apply', { name: 'Second One', contact: 'whatsapp', adult: true })), 'already_applied');
  const changed = { ...d.defaults, commissionBps: 1200, targetMinutes: 1800 };
  assert.equal((await as(finance, 'PUT', '/host-pay-rules/defaults', { ...changed, reason })).status, 403);
  ok(await as(agent, 'PUT', '/host-pay-rules/defaults', { ...changed, reason }));
  ok(await as(agent, 'POST', `/agencies/${id}/decision`, { action: 'approve', reason }));
  const s = ok(await me(u, 'GET', '/agency')).report.stats;
  assert.deepEqual([s.commissionBps, s.monthlyTarget, s.targetRequired], [1200, 20_000_000, false]);
  const h = await person();
  ok(await me(h, 'POST', '/host/apply', { about: 'I sing ghazals', adult: true }));
  ok(await as(agent, 'POST', `/hosts/${h.userId}/decision`, { action: 'approve', reason }));
  assert.deepEqual([ok(await me(h, 'GET', '/host')).host].map((x: any) => [x.targetMinutes, x.targetEarnings]), [[1800, 10_000_000]]);
  // The other tests make their own rules.
  await t.owner.query('DELETE FROM compensation_rules');
});

test('only the right roles manage hosts and only finance pays', async () => {
  const u = await person(), body = { publicId: u.publicId, targetMinutes: 0, targetEarnings: 0, reason };
  for (const a of [finance, moderator]) assert.equal((await as(a, 'POST', '/hosts', body)).status, 403);
  assert.equal((await as(moderator, 'GET', '/hosts')).status, 403);
  assert.equal((await as(finance, 'GET', '/hosts')).status, 200);
  assert.equal((await as(agent, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: 1, reason })).status, 403);
  assert.equal((await as(finance, 'POST', `/payroll/${LAST}/prepare`, { reason })).status, 403);
  await t.owner.query(`UPDATE admin_sessions SET confirmed_at = now() - interval '6 minutes' WHERE admin_id = $1`, [agent.id]);
  assert.equal(code(await as(agent, 'POST', '/hosts', body)), 'confirmation_required');
  await t.owner.query('UPDATE admin_sessions SET confirmed_at = now() WHERE admin_id = $1', [agent.id]);
});

test('host application: apply, approve, see it, and never under 18', async () => {
  const u = await person();
  assert.equal(ok(await me(u, 'GET', '/host')).host, null);
  assert.equal((await me(u, 'POST', '/host/apply', { about: 'I sing ghazals' })).status, 400, 'must state being an adult');
  ok(await me(u, 'POST', '/host/apply', { about: 'I sing ghazals', adult: true }));
  assert.equal(code(await me(u, 'POST', '/host/apply', { about: 'I sing ghazals', adult: true })), 'already_applied');
  assert.equal(ok(await as(agent, 'GET', '/hosts?status=applied')).hosts[0].userId, u.userId);
  assert.equal(code(await as(agent, 'POST', `/hosts/${u.userId}/decision`, { action: 'suspend', reason })), 'wrong_status');
  ok(await as(agent, 'POST', `/hosts/${u.userId}/decision`, { action: 'approve', reason }));
  const mine = ok(await me(u, 'GET', '/host'));
  assert.equal(mine.host.status, 'approved');
  assert.equal(mine.report.month, THIS);
  assert.equal(mine.report.stats.minutes, 0);
  const log = ok(await http(t.app, 'GET', `/v1/admin/audit?targetId=${u.userId}`, { cookie: boss.cookie }));
  assert.deepEqual([log[0].action, log[0].reason, log[0].adminEmail], ['host.approve', reason, agent.email]);

  const child = await person();
  await t.owner.query(`UPDATE profiles SET birth_date = (now() - interval '17 years')::date WHERE user_id = $1`, [child.userId]);
  assert.equal(code(await me(child, 'POST', '/host/apply', { about: 'I sing ghazals', adult: true })), 'adults_only');
  assert.equal(code(await me(child, 'POST', '/agency/apply', { name: 'Child Agency', contact: 'whatsapp', adult: true })), 'adults_only');
  assert.equal(code(await as(agent, 'POST', '/hosts', { publicId: child.publicId, targetMinutes: 0, targetEarnings: 0, reason })), 'adults_only');
});

test('joining an agency needs both sides', async () => {
  const a = await agency({ commissionBps: 0 }), b = await agency({ commissionBps: 0 }), h = await host();
  ok(await me(a.owner, 'POST', '/agency/invitations', { publicId: h.publicId }));
  const inv = ok(await me(h, 'GET', '/host')).requests[0];
  assert.equal(code(await me(a.owner, 'POST', `/agency/requests/${inv.id}`, { accept: true })), 'not_yours');
  assert.equal((await me(b.owner, 'POST', `/agency/requests/${inv.id}`, { accept: false })).status, 404, 'another agency cannot touch it');
  assert.equal((await me(fan, 'POST', `/host/requests/${inv.id}`, { accept: true })).status, 404);
  ok(await me(h, 'POST', `/host/requests/${inv.id}`, { accept: true }));
  assert.equal(ok(await me(h, 'GET', '/host')).agency.code, a.code);
  assert.equal(code(await me(b.owner, 'POST', '/agency/invitations', { publicId: h.publicId })), 'already_in_agency');
  assert.equal((await me(b.owner, 'DELETE', `/agency/hosts/${h.userId}`)).status, 404);
  ok(await me(h, 'DELETE', '/host/agency'));
  ok(await me(h, 'POST', '/host/join', { agencyCode: b.code.toLowerCase() }));
  const req = ok(await me(b.owner, 'GET', '/agency')).requests[0];
  assert.equal(code(await me(h, 'POST', `/host/requests/${req.id}`, { accept: true })), 'not_yours');
  ok(await me(b.owner, 'POST', `/agency/requests/${req.id}`, { accept: true }));
  ok(await me(b.owner, 'DELETE', `/agency/hosts/${h.userId}`));
  assert.equal(ok(await me(h, 'GET', '/host')).agency, null);
  assert.equal(code(await me(fan, 'POST', '/agency/invitations', { publicId: h.publicId })), 'no_agency');
  // Somebody who is not a host yet can be invited, and can accept once approved.
  const fresh = await person();
  assert.equal(code(await me(a.owner, 'POST', '/agency/invitations', { publicId: a.owner.publicId })), 'yourself');
  ok(await me(a.owner, 'POST', '/agency/invitations', { publicId: fresh.publicId }));
  const open = ok(await me(fresh, 'GET', '/host')).requests[0];
  assert.equal(code(await me(fresh, 'POST', `/host/requests/${open.id}`, { accept: true })), 'not_a_host');
  ok(await me(fresh, 'POST', '/host/apply', { about: 'I sing ghazals', agencyCode: a.code, adult: true }));
  ok(await as(agent, 'POST', `/hosts/${fresh.userId}/decision`, { action: 'approve', reason }));
  ok(await me(fresh, 'POST', `/host/requests/${open.id}`, { accept: true }));
  ok(await me(a.owner, 'DELETE', `/agency/hosts/${fresh.userId}`));
  // Two agencies accept the same host at the same moment: only one gets them.
  for (const x of [a, b]) ok(await me(h, 'POST', '/host/join', { agencyCode: x.code }));
  const ids = await Promise.all([a, b].map(async (x) => ok(await me(x.owner, 'GET', '/agency')).requests[0].id));
  const r = await Promise.all([a, b].map((x, i) => me(x.owner, 'POST', `/agency/requests/${ids[i]}`, { accept: true })));
  assert.deepEqual(r.map((x) => x.status).sort(), [204, 409]);
});

test('agency managers see hosts but no commission; owners can be replaced', async () => {
  const a = await agency({ commissionBps: 700 }), m = await person(), next = await person();
  ok(await as(agent, 'PUT', `/hosts/${m.userId}/agency`, { agencyId: a.id, role: 'manager', reason }));
  assert.equal(ok(await me(m, 'GET', '/agency')).report.stats.commissionBps, null);
  assert.equal(ok(await me(a.owner, 'GET', '/agency')).report.stats.commissionBps, 700);
  assert.equal(code(await as(agent, 'PUT', `/hosts/${a.owner.userId}/agency`, { agencyId: null, reason })), 'owns_agency');
  ok(await as(agent, 'PUT', `/agencies/${a.id}`, { ownerPublicId: next.publicId, code: 'NEWCODE', reason }));
  assert.equal(ok(await me(a.owner, 'GET', '/agency')).agency, null);
  assert.equal(ok(await me(next, 'GET', '/agency')).agency.code, 'NEWCODE');
  ok(await as(agent, 'POST', `/agencies/${a.id}/decision`, { action: 'suspend', reason }));
  assert.equal(code(await me(next, 'POST', '/agency/invitations', { publicId: m.publicId })), 'agency_not_active');
});

test('a month is prepared and paid once, with the numbers in force at that time', async () => {
  const small = await oldRule({ name: 'Bronze', minMinutes: 600, minGiftEarnings: 1000, rewardEarnings: 300 });
  await oldRule({ name: 'Silver', minMinutes: 1200, minGiftEarnings: 5000, rewardEarnings: 900 });
  const a = await agency({ commissionBps: 1000 }), b = await agency({ commissionBps: 2000 }), missed = await agency({ commissionBps: 5000, monthlyTarget: 100_000, targetRequired: true });
  const silver = await host({ agencyId: a.id }), bronze = await host({ agencyId: a.id }), few = await host({ agencyId: missed.id }), mover = await host({ agencyId: a.id }), bad = await host();
  await minutes(silver, `${LAST}-03`, 700); await minutes(silver, `${LAST}-04`, 500); await gift(silver, 5005, mid);
  await minutes(bronze, `${LAST}-03`, 1200); await gift(bronze, 4999, mid);
  // One minute short, and gifts just outside the month in Pakistan time, do not count.
  await minutes(few, `${LAST}-03`, 599); await gift(few, 9000, mid);
  await gift(bronze, 70_000, `${THIS}-01T00:00:00+05:00`);
  await gift(bronze, 80_000, new Date(Date.parse(`${LAST}-01T00:00:00+05:00`) - 1000).toISOString());
  const reversed = await gift(bronze, 60_000, mid);
  await t.db.tx(async (tx) => {
    const g = (await tx.one('SELECT ledger_transaction_id AS l FROM gift_transactions WHERE id = $1', [reversed]))!;
    await post(tx, { type: 'reversal', reference: `test-reversal:${reversed}`, reverses: g.l, reason, entries: [{ user: bronze.userId, account: 'eligible_earnings', amount: -60_000 }, { account: 'sys_earnings_issued', amount: 60_000 }] });
    await tx.query(`UPDATE gift_transactions SET status = 'reversed' WHERE id = $1`, [reversed]);
  });
  // Moved from A to B in the middle of the month: each agency earns from its own part.
  await t.owner.query('UPDATE agency_membership_history SET left_at = $2 WHERE user_id = $1', [mover.userId, mid]);
  await t.owner.query('UPDATE agency_members SET agency_id = $2 WHERE user_id = $1', [mover.userId, b.id]);
  await t.owner.query('UPDATE agency_membership_history SET joined_at = $3 WHERE user_id = $1 AND agency_id = $2', [mover.userId, b.id, mid]);
  await gift(mover, 200, `${LAST}-10T12:00:00+05:00`); await gift(mover, 400, `${LAST}-20T12:00:00+05:00`);
  await minutes(bad, `${LAST}-03`, 600); await gift(bad, 1000, mid);
  ok(await as(agent, 'POST', `/hosts/${bad.userId}/decision`, { action: 'suspend', reason }));

  assert.equal(code(await as(agent, 'POST', `/payroll/${THIS}/prepare`, { reason })), 'month_open');
  assert.equal(code(await as(finance, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: 5, reason })), 'not_prepared');
  ok(await as(agent, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  let p = await payroll();
  assert.deepEqual([line(p, silver.userId).amount, line(p, silver.userId).ruleName], [900, 'Silver']);
  assert.deepEqual([line(p, bronze.userId).amount, line(p, bronze.userId).giftEarnings], [300, 4999]);
  assert.equal(line(p, few.userId), undefined);
  assert.equal(line(p, missed.id), undefined, 'a required target was missed');
  assert.equal(line(p, a.id).amount, Math.floor((5005 + 4999 + 200) / 10), 'rounded down');
  assert.equal(line(p, b.id).amount, 80);
  assert.equal(line(p, bad.userId).status, 'held');
  assert.equal(code(await as(agent, 'POST', `/payroll/lines/${line(p, bad.userId).id}/hold`, { hold: false, reason })), 'still_blocked');

  // A person's hold survives preparing again.
  ok(await as(agent, 'POST', `/payroll/lines/${line(p, bronze.userId).id}/hold`, { hold: true, reason: 'checking gifts' }));
  ok(await as(agent, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  p = await payroll();
  assert.equal(line(p, bronze.userId).holdReason, 'checking gifts');
  const total = 900 + 1020 + 80;
  assert.deepEqual(p.totals, { ready: total, held: 600, paid: 0 });

  const before = [await earnings(silver), await earnings(a.owner), await earnings(bronze)];
  assert.equal(code(await as(finance, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: total + 1, reason })), 'total_changed');
  const pays = await Promise.all([1, 2].map(() => as(finance, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: total, reason })));
  assert.equal(pays.reduce((s, r) => s + (r.body.paid ?? 0), 0), 3, 'two presses pay three lines once');
  assert.deepEqual([await earnings(silver), await earnings(a.owner), await earnings(bronze)], [before[0] + 900, before[1] + 1020, before[2]]);

  // The rest later: the held one is released, the suspended host is active again.
  ok(await as(agent, 'POST', `/hosts/${bad.userId}/decision`, { action: 'reactivate', reason }));
  p = await payroll();
  ok(await as(agent, 'POST', `/payroll/lines/${line(p, bronze.userId).id}/hold`, { hold: false, reason }));
  ok(await as(agent, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  assert.deepEqual((await payroll()).totals, { ready: 600, held: 0, paid: total });
  assert.equal(ok(await as(finance, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: 600, reason })).paid, 2);
  assert.equal(await earnings(silver), before[0] + 900);

  await assert.rejects(t.owner.query(`UPDATE payroll_lines SET amount = 1 WHERE status = 'paid'`), /final/);
  assert.equal(ok(await http(t.app, 'GET', '/v1/admin/finance/reconciliation', { cookie: boss.cookie })).healthy, true);
  const view = ok(await me(silver, 'GET', `/host?month=${LAST}`));
  assert.deepEqual([view.report.stats.minutes, view.report.stats.giftEarnings, view.report.stats.reward], [1200, 5005, 900]);
  assert.equal(view.report.history.find((x: any) => x.month === LAST).status, 'paid');
  assert.equal(view.report.daily.reduce((s: number, d: any) => s + d.giftEarnings, 0), 5005);
  const av = ok(await me(a.owner, 'GET', `/agency?month=${LAST}`));
  assert.equal(av.report.stats.commission, 1020);
  assert.deepEqual(av.report.members.filter((x: any) => x.role !== 'owner').map((x: any) => [x.userId, x.giftEarnings, x.current]), [[silver.userId, 5005, true], [bronze.userId, 4999, true], [mover.userId, 200, false]]);
  // Ending a rule now does not change the month already worked.
  ok(await as(agent, 'POST', `/host-pay-rules/${small}/end`, { until: THIS, reason }));
  assert.deepEqual(ok(await me(silver, 'GET', `/host?month=${LAST}`)).rules.map((r: any) => r.name), ['Bronze', 'Silver']);
  assert.deepEqual(ok(await me(silver, 'GET', '/host')).rules.map((r: any) => r.name), ['Silver']);
});

test('daily and weekly bonuses: every day and every finished week once, in the month its Sunday is in', async () => {
  const day = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const first = `${LAST}-01`, monday = day(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7)); // of the week the month begins in
  await oldRule({ name: 'Day', period: 'day', minMinutes: 60, minGiftEarnings: 100, rewardEarnings: 7 });
  await oldRule({ name: 'Better day', period: 'day', minMinutes: 120, minGiftEarnings: 100, rewardEarnings: 11 });
  await oldRule({ name: 'Week', period: 'week', minMinutes: 180, minGiftEarnings: 300, rewardEarnings: 1000 });
  assert.equal((await rule({ period: 'day', minMinutes: 1441 })).status, 400);
  const h = await host(), work = async (d: string, m: number, g: number) => { await minutes(h, d, m); if (g) await gift(h, g, `${d}T20:00:00+05:00`); };
  const w2 = day(monday, 7); // the first full week after it
  await work(w2, 60, 100); await work(day(w2, 1), 130, 200); await work(day(w2, 2), 59, 500); await work(day(w2, 3), 300, 0);
  // The week that runs into this month: its days belong to last month, its weekly bonus does not.
  const end = day(`${THIS}-01`, -1), endMonday = day(end, -((new Date(`${end}T00:00:00Z`).getUTCDay() + 6) % 7)), whole = day(endMonday, 6) === end;
  await work(end, 200, 400);
  const s = ok(await me(h, 'GET', `/host?month=${LAST}`)).report.stats;
  assert.deepEqual([s.daysMet, s.weeksMet, s.bonus], [3, whole ? 2 : 1, 7 + 11 + 11 + (whole ? 2000 : 1000)]);
  assert.equal(s.reward, s.salary + s.bonus);
  ok(await as(agent, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  const l = line(await payroll(), h.userId);
  assert.deepEqual([l.amount, l.bonus, l.daysMet, l.weeksMet, l.agencyBonus], [s.reward, s.bonus, 3, s.weeksMet, 0]);
  if (!whole) assert.equal(ok(await me(h, 'GET', '/host')).report.stats.weeksMet, 1, 'the straddling week counts in this month');

  // Today and this week, for the host.
  const now = new Date(), start = new Date(now.getTime() - 60_000).toISOString();
  await onMic(h, start, now.toISOString()); await gift(h, 50, now.toISOString());
  const live = ok(await me(h, 'GET', '/host')).report.now;
  assert.ok(live.day.giftEarnings >= 50 && live.week.giftEarnings >= live.day.giftEarnings && live.week.minutes >= 1, JSON.stringify(live));
  await t.owner.query(`DELETE FROM compensation_rules WHERE period <> 'month'`);
});

test('an agency sets a target and shares its commission with the hosts who reach it', async () => {
  const a = await agency({ commissionBps: 1000 }), good = await host({ agencyId: a.id }), low = await host({ agencyId: a.id }), manager = await person(), outside = await host();
  ok(await as(agent, 'PUT', `/hosts/${manager.userId}/agency`, { agencyId: a.id, role: 'manager', reason }));
  await minutes(good, `${LAST}-05`, 100); await gift(good, 10_009, mid); await minutes(low, `${LAST}-05`, 99); await gift(low, 50_000, mid);
  const plan = { minMinutes: 100, minGiftEarnings: 5000, shareBps: 2500 };
  assert.equal(code(await me(manager, 'PUT', '/agency/plan', plan)), 'owner_only');
  assert.equal((await me(a.owner, 'PUT', '/agency/plan', { ...plan, shareBps: 9001 })).status, 400, 'never the whole commission');
  assert.equal(ok(await me(a.owner, 'PUT', '/agency/plan', plan)).from, THIS);
  assert.equal(ok(await me(good, 'GET', '/host')).plan.shareBps, 2500);
  // A change waits for the next month; hosts keep what they were promised.
  assert.equal(ok(await me(a.owner, 'PUT', '/agency/plan', { ...plan, shareBps: 0 })).from, nextMonth(THIS));
  const seen = ok(await me(a.owner, 'GET', '/agency'));
  assert.deepEqual([seen.plan.shareBps, seen.nextPlan.shareBps], [2500, 0]);

  await t.owner.query(`UPDATE agency_host_plans SET effective_from = '2026-01-01' WHERE agency_id = $1 AND share_bps > 0`, [a.id]);
  ok(await as(agent, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  const p = await payroll();
  assert.equal(line(p, a.id).amount, Math.floor(60_009 / 10) - 250, 'taken from the commission');
  assert.equal(line(p, a.id).agencyBonus, 250);
  assert.equal(line(p, good.userId).agencyBonus, 250);
  assert.equal(line(p, low.userId)?.agencyBonus ?? 0, 0, 'one minute short');
  const view = ok(await me(a.owner, 'GET', `/agency?month=${LAST}`)).report;
  assert.deepEqual([view.stats.commission, view.stats.hostBonus, view.stats.net], [6000, 250, 5750]);
  assert.equal(view.members.find((m: any) => m.userId === good.userId).bonus, 250);
  assert.ok(view.members.find((m: any) => m.userId === good.userId).now.week);
  const less = ok(await me(manager, 'GET', `/agency?month=${LAST}`)).report;
  assert.deepEqual([less.stats.hostBonus, less.stats.net, less.members[0].bonus], [null, null, null]);

  // A host's own target, by the owner or a manager, and only inside the agency.
  const target = { targetMinutes: 900, targetEarnings: 77 };
  ok(await me(manager, 'PUT', `/agency/hosts/${good.userId}/targets`, target));
  assert.equal(ok(await me(good, 'GET', '/host')).host.targetEarnings, 77);
  assert.equal((await me(a.owner, 'PUT', `/agency/hosts/${outside.userId}/targets`, target)).status, 404);
  assert.equal((await me(good, 'PUT', `/agency/hosts/${low.userId}/targets`, target)).status, 403);
  // A required target that is missed pays no commission, so there is nothing to share.
  await t.owner.query('UPDATE agency_terms SET monthly_target = 1000000, target_required = true WHERE agency_id = $1', [a.id]);
  assert.equal(ok(await me(good, 'GET', `/host?month=${LAST}`)).report.stats.agencyBonus, 0);
});

test('a large month needs two administrators', async () => {
  const h = await host();
  await oldRule({ name: 'Star', minGiftEarnings: 1_000_000, rewardEarnings: 10_000_000 });
  await gift(h, 1_000_000, mid);
  ok(await as(boss, 'POST', `/payroll/${LAST}/prepare`, { reason }));
  const p = await payroll();
  assert.deepEqual([p.needsSecondAdmin, p.mayPay], [true, false]);
  const pay = (a: A) => as(a, 'POST', `/payroll/${LAST}/pay`, { expectedTotal: p.totals.ready, reason });
  assert.equal(code(await pay(boss)), 'own_request');
  // Suspended after it was prepared: nobody is paid until it is prepared again.
  ok(await as(agent, 'POST', `/hosts/${h.userId}/decision`, { action: 'suspend', reason }));
  assert.equal(code(await pay(boss2)), 'prepare_again');
  ok(await as(agent, 'POST', `/hosts/${h.userId}/decision`, { action: 'reactivate', reason }));
  const before = await earnings(h);
  assert.equal(ok(await pay(boss2)).total, p.totals.ready);
  assert.equal(await earnings(h), before + 10_000_000);
});

test('microphone time: split at midnight in Pakistan, added in seconds, counted from approval', async () => {
  const h = await host();
  await onMic(h, `${LAST}-10T23:30:00+05:00`, `${LAST}-11T00:45:00+05:00`);
  for (const at of ['10:00:00', '11:00:00']) await onMic(h, `${LAST}-11T${at}+05:00`, new Date(Date.parse(`${LAST}-11T${at}+05:00`) + 90_000).toISOString());
  // The last evening of the month before runs into this month: only the part after midnight counts.
  await onMic(h, new Date(Date.parse(`${LAST}-01T00:00:00+05:00`) - 3_600_000).toISOString(), `${LAST}-01T00:10:00+05:00`);
  const get = async () => ok(await as(agent, 'GET', `/hosts/${h.userId}?month=${LAST}`)).report;
  let r = await get();
  assert.equal(r.stats.minutes, 75 + 3 + 10);
  assert.deepEqual(r.daily.filter((d: any) => d.minutes).map((d: any) => [d.day.slice(8), d.minutes]), [['01', 10], ['10', 30], ['11', 48]]);
  await t.owner.query('UPDATE hosts SET approved_at = $2 WHERE user_id = $1', [h.userId, `${LAST}-11T00:15:00+05:00`]);
  r = await get();
  assert.equal(r.stats.minutes, 30 + 3);
});

test('rules and commission cannot be changed for a past month', async () => {
  const a = await agency({ commissionBps: 100 });
  assert.equal(code(await rule({ minMinutes: 1, from: LAST })), 'past_month');
  assert.equal((await rule({})).status, 400, 'a rule needs a condition');
  const terms = { commissionBps: 900, monthlyTarget: 0, targetRequired: false };
  assert.equal(code(await as(agent, 'PUT', `/agencies/${a.id}/terms`, { terms, from: LAST, reason })), 'past_month');
  assert.equal((await as(agent, 'PUT', `/agencies/${a.id}/terms`, { terms: { ...terms, commissionBps: 5001 }, from: THIS, reason })).status, 400);
  ok(await as(agent, 'PUT', `/agencies/${a.id}/terms`, { terms, from: nextMonth(THIS), reason }));
  assert.equal(ok(await me(a.owner, 'GET', '/agency')).report.stats.commissionBps, 100, 'not in force yet');
  assert.equal((await me(a.owner, 'GET', `/agency?month=${nextMonth(THIS)}`)).status, 400);
});

test('deleting an account ends host and agency work', async () => {
  const a = await agency({ commissionBps: 0 }), h = await host({ agencyId: a.id });
  ok(await me(h, 'DELETE', ''));
  const seen = ok(await as(agent, 'GET', `/hosts/${h.userId}`));
  assert.deepEqual([seen.status, seen.agencyId, seen.about], ['suspended', null, '']);
  ok(await me(a.owner, 'DELETE', ''));
  assert.equal(ok(await as(agent, 'GET', `/agencies/${a.id}`)).status, 'suspended');
  assert.equal(code(await as(agent, 'POST', `/agencies/${a.id}/decision`, { action: 'reactivate', reason })), 'owner_deleted');
  const next = await person();
  ok(await as(agent, 'PUT', `/agencies/${a.id}`, { ownerPublicId: next.publicId, reason }));
  ok(await as(agent, 'POST', `/agencies/${a.id}/decision`, { action: 'reactivate', reason }));
});

test('lists, search and rankings', async () => {
  const hosts = ok(await as(finance, 'GET', `/hosts?month=${LAST}&status=approved`));
  assert.equal(hosts.hosts[0].rank, 1);
  assert.ok(hosts.hosts[0].giftEarnings >= hosts.hosts[1].giftEarnings);
  const first = hosts.hosts[0];
  assert.equal(ok(await as(agent, 'GET', `/hosts?q=${first.publicId}`)).hosts[0].userId, first.userId);
  assert.equal(ok(await as(agent, 'GET', '/hosts?q=%25')).total, 0);
  const ag = ok(await as(agent, 'GET', `/agencies?month=${LAST}&status=approved`));
  assert.equal(ag.agencies[0].rank, 1);
  assert.equal(ok(await as(agent, 'GET', `/agencies?q=${ag.agencies[0].code}`)).total, 1);
  const months = ok(await as(finance, 'GET', '/payroll'));
  assert.equal(months[0].month, LAST);
  assert.equal(months.length <= 25, true);
  assert.equal(ok(await as(finance, 'GET', `/hosts/${first.userId}`)).withdrawals.length, 0);
  assert.equal(ok(await as(agent, 'GET', `/hosts/${first.userId}`)).withdrawals, null);
});
