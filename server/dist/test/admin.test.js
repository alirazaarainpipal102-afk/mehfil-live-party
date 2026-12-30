import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openApi } from '../src/app.js';
import { http, newAdmin, newUser, nextCode, PASSWORD, setup } from './helpers.js';
let t;
let boss, finance, moderator;
before(async () => { t = await setup(); boss = await newAdmin(t, ['super_admin']); finance = await newAdmin(t, ['finance_admin']); moderator = await newAdmin(t, ['moderator']); });
after(() => t.close());
const as = (a, method, url, body) => http(t.app, method, url, { cookie: a.cookie, body });
const expire = (a) => t.owner.query(`UPDATE admin_sessions SET confirmed_at = now() - interval '6 minutes' WHERE admin_id = $1`, [a.id]);
test('every route in the API states who may call it, and none under /admin is open', async () => {
    const doc = openApi(t.app);
    const paths = Object.entries(doc.paths).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${p}`));
    assert.ok(paths.length > 30, `${paths.length} routes`);
    const id = '00000000-0000-4000-8000-000000000000';
    for (const p of paths) {
        const [m, url] = p.split(' ');
        if (!url.includes('/admin/') || ['/v1/admin/auth/login', '/v1/admin/auth/setup'].includes(url))
            continue;
        const res = await http(t.app, m, url.replace('{id}', id), { body: m === 'GET' ? undefined : {}, headers: { 'x-mehfil-admin': '1' } });
        assert.equal(res.status, 401, p);
    }
});
test('a password alone opens nothing', async () => {
    const login = await http(t.app, 'POST', '/v1/admin/auth/login', { body: { email: boss.email, password: PASSWORD } });
    assert.equal(login.status, 200);
    assert.ok(login.raw.cookies[0].httpOnly && login.raw.cookies[0].sameSite === 'Strict');
    assert.equal((await http(t.app, 'GET', '/v1/admin/users', { cookie: login.cookie })).body.error.code, 'mfa_required');
    assert.deepEqual(Object.keys((await http(t.app, 'GET', '/v1/admin/auth/me', { cookie: login.cookie })).body), ['email', 'mfa', 'mfaEnabled']);
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/mfa/enrol', { cookie: login.cookie, body: {} })).status, 409, 'cannot replace an existing authenticator');
    const code = await nextCode(t, boss.id, boss.secret);
    const ok = await http(t.app, 'POST', '/v1/admin/auth/mfa/verify', { cookie: login.cookie, body: { code } });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.recoveryCodes, null);
    assert.equal((await http(t.app, 'GET', '/v1/admin/users', { cookie: login.cookie })).status, 401, 'the token from before the second step is dead');
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/confirm', { cookie: ok.cookie, body: { code } })).status, 400, 'a code works once');
});
test('a recovery code signs in once', async () => {
    const go = async () => {
        const l = await http(t.app, 'POST', '/v1/admin/auth/login', { body: { email: moderator.email, password: PASSWORD } });
        return http(t.app, 'POST', '/v1/admin/auth/mfa/verify', { cookie: l.cookie, body: { code: moderator.recovery[0] } });
    };
    assert.equal((await go()).status, 200);
    assert.equal((await go()).status, 400);
});
test('five wrong passwords lock the account, and all failures look the same', async () => {
    const x = await newAdmin(t, ['game_admin']);
    const tryIt = (email, password) => http(t.app, 'POST', '/v1/admin/auth/login', { body: { email, password } });
    const messages = new Set();
    for (let i = 0; i < 5; i++)
        messages.add((await tryIt(x.email, 'wrong')).body.error.message);
    messages.add((await tryIt(x.email, PASSWORD)).body.error.message);
    messages.add((await tryIt('nobody@example.com', 'wrong')).body.error.message);
    assert.equal(messages.size, 1);
    const events = await as(boss, 'GET', '/v1/admin/login-events');
    assert.ok(events.body.some((e) => e.email === x.email && e.outcome === 'locked'));
});
test('roles are enforced by the server and apply at once', async () => {
    assert.equal((await as(moderator, 'GET', '/v1/admin/users')).status, 200);
    for (const url of ['/v1/admin/admins', '/v1/admin/audit', '/v1/admin/finance/reconciliation', '/v1/admin/finance/approvals'])
        assert.equal((await as(moderator, 'GET', url)).status, 403, url);
    assert.equal((await as(finance, 'GET', '/v1/admin/admins')).status, 403);
    assert.equal((await as(finance, 'POST', '/v1/admin/admins', { email: 'z@example.com', name: 'Zed', roles: ['super_admin'] })).status, 403);
    const x = await newAdmin(t, ['finance_admin']);
    assert.equal((await as(x, 'GET', '/v1/admin/finance/reconciliation')).status, 200);
    assert.equal((await as(boss, 'PUT', `/v1/admin/admins/${x.id}/roles`, { roles: ['game_admin'], reason: 'moved teams' })).status, 204);
    assert.equal((await as(x, 'GET', '/v1/admin/finance/reconciliation')).status, 403);
    await as(boss, 'PUT', `/v1/admin/admins/${x.id}/status`, { status: 'suspended', reason: 'left the company' });
    assert.equal((await as(x, 'GET', '/v1/admin/dashboard?from=2026-01-01&to=2026-01-02')).status, 401);
});
test('administrators are created with a one-time link and cannot change themselves', async () => {
    const r = await as(boss, 'POST', '/v1/admin/admins', { email: 'new@example.com', name: 'New Person', roles: ['support_admin'] });
    assert.equal(r.status, 201);
    const body = { token: r.body.setupLink.split('#')[1], password: 'a long password' };
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/setup', { body: { ...body, password: 'short' } })).status, 400);
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/setup', { body })).status, 204);
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/setup', { body })).status, 400);
    assert.equal((await as(boss, 'POST', '/v1/admin/admins', { email: 'NEW@example.com', name: 'Again', roles: ['moderator'] })).status, 409);
    assert.equal((await as(boss, 'PUT', `/v1/admin/admins/${boss.id}/roles`, { roles: ['moderator'], reason: 'testing' })).status, 403);
});
test('a reset link can clear a lost authenticator and ends old sessions', async () => {
    const x = await newAdmin(t, ['moderator']);
    const r = await as(boss, 'POST', `/v1/admin/admins/${x.id}/reset`, { resetMfa: true, reason: 'lost phone' });
    await http(t.app, 'POST', '/v1/admin/auth/setup', { body: { token: r.body.setupLink.split('#')[1], password: 'another long one' } });
    assert.equal((await as(x, 'GET', '/v1/admin/users')).status, 401);
    const l = await http(t.app, 'POST', '/v1/admin/auth/login', { body: { email: x.email, password: 'another long one' } });
    assert.equal((await http(t.app, 'POST', '/v1/admin/auth/mfa/enrol', { cookie: l.cookie, body: {} })).status, 200);
});
test('changes need the header, and sensitive ones a fresh code', async () => {
    const u = await newUser(t), url = `/v1/admin/users/${u.userId}/moderation`, body = { action: 'warning', reason: 'please be polite' };
    assert.equal((await t.app.inject({ method: 'POST', url, payload: body, headers: { cookie: moderator.cookie } })).statusCode, 403);
    await expire(moderator);
    assert.equal((await as(moderator, 'POST', url, body)).body.error.code, 'confirmation_required');
    assert.equal((await as(moderator, 'POST', '/v1/admin/auth/confirm', { code: await nextCode(t, moderator.id, moderator.secret) })).status, 204);
    assert.equal((await as(moderator, 'POST', url, body)).status, 204);
});
test('a ban signs the person out, ends by itself, and is logged', async () => {
    const u = await newUser(t), url = `/v1/admin/users/${u.userId}/moderation`;
    assert.equal((await as(moderator, 'POST', url, { action: 'ban', reason: 'abusive language', until: '2020-01-01T00:00:00Z' })).status, 400);
    assert.equal((await as(moderator, 'POST', url, { action: 'verify', reason: 'known person' })).status, 403, 'moderators cannot verify');
    await as(moderator, 'POST', url, { action: 'ban', reason: 'abusive language', until: new Date(Date.now() + 864e5).toISOString() });
    assert.equal((await http(t.app, 'GET', '/v1/me', { token: u.accessToken })).status, 401);
    assert.equal((await http(t.app, 'POST', '/v1/auth/refresh', { body: { refreshToken: u.refreshToken } })).status, 401);
    await t.owner.query(`UPDATE users SET status_until = now() - interval '1 second' WHERE id = $1`, [u.userId]);
    await t.owner.query(`UPDATE otp_codes SET consumed_at = NULL WHERE phone = $1`, [u.phone]);
    assert.equal((await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone: u.phone, code: t.sms.codes.get(u.phone), deviceId: u.deviceId } })).status, 200);
    const log = await as(boss, 'GET', `/v1/admin/audit?targetId=${u.userId}`);
    assert.equal(log.body[0].action, 'user.ban');
    assert.equal(log.body[0].reason, 'abusive language');
    assert.equal(log.body[0].adminEmail, moderator.email);
    await assert.rejects(t.owner.query('DELETE FROM audit_logs'));
});
test('phone numbers are hidden without permission; search treats % as text', async () => {
    const u = await newUser(t);
    const seen = await as(moderator, 'GET', `/v1/admin/users/${u.userId}`);
    assert.match(seen.body.phone, /•/);
    assert.equal(seen.body.wallet, null);
    assert.equal((await as(finance, 'GET', `/v1/admin/users/${u.userId}`)).body.phone, u.phone);
    const q = encodeURIComponent(u.phone);
    assert.equal((await as(moderator, 'GET', `/v1/admin/users?q=${q}`)).body.total, 0);
    assert.equal((await as(finance, 'GET', `/v1/admin/users?q=${q}`)).body.total, 1);
    assert.equal((await as(finance, 'GET', '/v1/admin/users?q=%25')).body.total, 0);
});
test('adjustments: small ones post once, large ones need a second person', async () => {
    const u = await newUser(t);
    const base = { userId: u.userId, account: 'purchased_coins', reason: 'missing recharge', referenceTransaction: 'JC-1001' };
    const url = '/v1/admin/finance/adjustments', coins = async () => (await http(t.app, 'GET', '/v1/me/wallet', { token: u.accessToken })).body.purchasedCoins;
    const small = { ...base, amount: 1_000_000, requestId: 'request-0001' };
    const r = await Promise.all([as(finance, 'POST', url, small), as(finance, 'POST', url, small)]);
    assert.deepEqual(r.map((x) => x.body.status), ['posted', 'posted']);
    assert.equal(await coins(), 1_000_000, 'the repeated request changed nothing');
    assert.equal((await as(finance, 'POST', url, { ...base, amount: -2_000_000, requestId: 'request-0002' })).body.error.code, 'insufficient_balance');
    assert.equal((await as(finance, 'POST', url, { ...base, amount: 5, reason: '', requestId: 'request-0003' })).status, 400);
    // 1 + 6 million is under the limit of 10; another 6 would pass it, so splitting does not help.
    assert.equal((await as(finance, 'POST', url, { ...base, amount: 6_000_000, requestId: 'request-0004' })).body.status, 'posted');
    const big = await as(finance, 'POST', url, { ...base, amount: 6_000_000, requestId: 'request-0005' });
    assert.equal(big.body.status, 'needs_approval');
    assert.equal(await coins(), 7_000_000);
    const decide = (a, approve = true) => as(a, 'POST', `/v1/admin/finance/approvals/${big.body.approvalId}`, { approve, note: 'checked receipt' });
    assert.equal((await decide(finance)).body.error.code, 'own_request');
    assert.equal((await decide(moderator)).status, 403);
    const both = await Promise.all([decide(boss), decide(boss)]);
    assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
    assert.equal(await coins(), 13_000_000);
    assert.equal((await as(boss, 'GET', '/v1/admin/finance/reconciliation')).body.healthy, true);
});
test('dashboard numbers come from the records and hide money from other roles', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    const url = `/v1/admin/dashboard?from=${today}&to=${today}`;
    const users = Number((await t.owner.query('SELECT count(*) FROM users')).rows[0].count);
    const b = (await as(boss, 'GET', url)).body;
    assert.equal(b.now.registeredUsers, users);
    assert.equal(b.period.newUsers, users);
    assert.deepEqual(b.daily.map((d) => [d.day, d.newUsers]), [[today, users]]);
    assert.equal(b.finance.now.purchasedCoins, 13_000_000);
    assert.equal((await as(moderator, 'GET', url)).body.finance, null);
    assert.equal((await as(boss, 'GET', '/v1/admin/dashboard?from=2026-02-02&to=2026-01-01')).status, 400);
});
