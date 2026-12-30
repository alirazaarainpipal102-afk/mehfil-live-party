import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair, createLocalJWKSet, type CryptoKey } from 'jose';
import { GoogleVerifier } from '../src/auth/tokens.js';
import { http, newUser, setup, type T } from './helpers.js';

let t: T, key: CryptoKey;
before(async () => {
  const pair = await generateKeyPair('RS256');
  key = pair.privateKey;
  const jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256' }] });
  t = await setup((c) => new (class extends GoogleVerifier { protected override keys = jwks; })(c));
});
after(() => t.close());

const phone = '+923331234567', device = { deviceId: 'device-0001' };

test('phone sign-in creates one account and signs in to it again', async () => {
  const a = await newUser(t);
  assert.equal(a.isNew, true);
  const me = await http(t.app, 'GET', '/v1/me', { token: a.accessToken });
  assert.equal(me.body.phone, a.phone);
  assert.match(me.body.username, /^user\d+$/);
  await t.owner.query('UPDATE otp_codes SET created_at = created_at');
  const { Limiter } = await import('../src/common/limiter.js');
  await t.app.get(Limiter).redis.flushdb();
  await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone: a.phone } });
  const again = await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone: a.phone, code: t.sms.codes.get(a.phone), ...device } });
  assert.equal(again.body.userId, a.userId);
  assert.equal(again.body.isNew, false);
});

test('a code cannot be guessed, reused or requested repeatedly', async () => {
  assert.equal((await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone } })).status, 200);
  assert.equal((await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone } })).status, 429);
  const code = t.sms.codes.get(phone)!, wrong = code === '000000' ? '111111' : '000000';
  const tries = await Promise.all(Array.from({ length: 8 }, () => http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone, code: wrong, ...device } })));
  assert.ok(tries.every((r) => r.status === 400));
  assert.equal((await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone, code, ...device } })).status, 400, 'five guesses spend the code');
  const stored = await t.owner.query('SELECT code_hash FROM otp_codes WHERE phone = $1', [phone]);
  assert.ok(!stored.rows[0].code_hash.includes(code));
});

test('the same correct code sent twice at once signs in once', async () => {
  const p = '+923330000001';
  await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone: p } });
  const body = { phone: p, code: t.sms.codes.get(p), ...device };
  const r = await Promise.all([http(t.app, 'POST', '/v1/auth/otp/verify', { body }), http(t.app, 'POST', '/v1/auth/otp/verify', { body })]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 400]);
});

test('Google sign-in accepts only tokens for this app', async () => {
  const make = (o: { aud?: string; iss?: string; sub?: string }) => new SignJWT({ email: 'x@example.com', email_verified: true, name: 'Sana' })
    .setProtectedHeader({ alg: 'RS256' }).setSubject(o.sub ?? 'g1').setIssuer(o.iss ?? 'https://accounts.google.com').setAudience(o.aud ?? 'test-client').setExpirationTime('5m').sign(key);
  const send = async (idToken: string) => http(t.app, 'POST', '/v1/auth/google', { body: { idToken, ...device } });
  const good = await make({});
  const [a, b] = await Promise.all([send(good), send(good)]);
  assert.equal(a.status, 200);
  assert.equal(a.body.userId, b.body.userId, 'two first sign-ins make one account');
  assert.equal((await send(await make({ aud: 'another-app' }))).status, 401);
  assert.equal((await send(await make({ iss: 'https://evil.example' }))).status, 401);
  assert.equal((await send(good.slice(0, -4) + 'AAAA')).status, 401);
});

test('refresh rotates; a stolen old token ends the session', async () => {
  const u = await newUser(t);
  const r1 = await http(t.app, 'POST', '/v1/auth/refresh', { body: { refreshToken: u.refreshToken } });
  assert.equal(r1.status, 200);
  // Lost reply: the same token may be retried within a minute.
  const r2 = await http(t.app, 'POST', '/v1/auth/refresh', { body: { refreshToken: u.refreshToken } });
  assert.equal(r2.status, 200);
  await t.owner.query(`UPDATE sessions SET last_used_at = now() - interval '2 minutes' WHERE user_id = $1`, [u.userId]);
  assert.equal((await http(t.app, 'POST', '/v1/auth/refresh', { body: { refreshToken: u.refreshToken } })).status, 401);
  assert.equal((await http(t.app, 'GET', '/v1/me', { token: r2.body.accessToken })).status, 401, 'the whole session is over');
});

test('logout takes effect at once', async () => {
  const u = await newUser(t);
  assert.equal((await http(t.app, 'POST', '/v1/auth/logout', { token: u.accessToken })).status, 204);
  assert.equal((await http(t.app, 'GET', '/v1/me', { token: u.accessToken })).status, 401);
  assert.equal((await http(t.app, 'POST', '/v1/auth/refresh', { body: { refreshToken: u.refreshToken } })).status, 401);
});

test('profile changes are validated and usernames are unique', async () => {
  const [a, b] = [await newUser(t), await newUser(t)];
  const patch = (u: typeof a, body: object) => http(t.app, 'PATCH', '/v1/me', { token: u.accessToken, body });
  assert.equal((await patch(a, { username: 'Sana_01', displayName: 'ثنا', language: 'ur' })).body.username, 'sana_01');
  assert.equal((await patch(b, { username: 'SANA_01' })).body.error.code, 'username_taken');
  assert.equal((await patch(b, { username: 'admin_x' })).status, 400);
  assert.equal((await patch(b, { status: 'active' })).status, 400, 'unknown fields are refused');
  assert.equal((await patch(b, { displayName: '' })).status, 400);
});

test('one user cannot touch another user\'s session', async () => {
  const [a, b] = [await newUser(t), await newUser(t)];
  const s = await http(t.app, 'GET', '/v1/me/sessions', { token: a.accessToken });
  assert.equal((await http(t.app, 'DELETE', `/v1/me/sessions/${s.body[0].id}`, { token: b.accessToken })).status, 404);
});

test('account deletion removes personal data and frees the phone number', async () => {
  const u = await newUser(t);
  assert.equal((await http(t.app, 'DELETE', '/v1/me', { token: u.accessToken })).status, 204);
  assert.equal((await http(t.app, 'GET', '/v1/me', { token: u.accessToken })).status, 401);
  const { rows } = await t.owner.query('SELECT phone, email, status FROM users WHERE id = $1', [u.userId]);
  assert.deepEqual(rows[0], { phone: null, email: null, status: 'deleted' });
});

test('a test number uses its fixed code and never sends an SMS', async () => {
  const p = '+923009999999';
  await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone: p } });
  assert.equal(t.sms.codes.has(p), false);
  assert.equal((await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone: p, code: '123456', ...device } })).status, 400);
  assert.equal((await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone: p, code: '482913', ...device } })).status, 200);
});

test('the first-administrator link is offered only while nobody has used one', async () => {
  const { AdminAuthService } = await import('../src/admin/admin-auth.js');
  const auth = t.app.get(AdminAuthService), offer = () => auth.superAdminLink('owner@example.com', 'Owner', false, true);
  const old = (await offer())!, link = (await offer())!;
  const set = (l: string) => http(t.app, 'POST', '/v1/admin/auth/setup', { body: { token: l.split('#')[1], password: 'a long password' } });
  assert.equal((await set(old)).status, 400, 'a newer link replaces the older');
  assert.equal((await set(link)).status, 204);
  assert.equal(await offer(), null);
});
