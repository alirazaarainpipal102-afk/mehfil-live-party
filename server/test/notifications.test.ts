import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { loadConfig, type Config } from '../src/common/config.js';
import { FcmSender } from '../src/notifications/push.js';
import { NotificationWorker } from '../src/notifications/worker.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, boss: A, support: A, worker: NotificationWorker;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>>;
before(async () => { t = await setup(); boss = await newAdmin(t, ['super_admin']); support = await newAdmin(t, ['support_admin']); worker = t.app.get(NotificationWorker); });
after(() => t.close());
const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin/notifications${url}`, { cookie: a.cookie, body });
const inbox = async (u: U) => (await http(t.app, 'GET', '/v1/me/notifications', { token: u.accessToken })).body;
const publicId = async (u: U) => (await t.db.one('SELECT public_id FROM users WHERE id = $1', [u.userId]))!.public_id as number;
const campaign = (o: object = {}) => ({ kind: 'announcement', title: 'Eid Mubarak', body: 'Join us tonight.', titleUr: 'عید مبارک', bodyUr: 'آج رات شامل ہوں۔', audience: {}, requestId: randomUUID(), ...o });
const device = (u: U, id: string) => http(t.app, 'PUT', '/v1/me/push-device', { token: u.accessToken, body: { id, idType: 'fid', platform: 'android' } });

test('an announcement reaches everybody once, in their language, and is pushed to signed-in phones only', async () => {
  const en = await newUser(t), ur = await newUser(t), out = await newUser(t), banned = await newUser(t);
  await http(t.app, 'PATCH', '/v1/me', { token: ur.accessToken, body: { language: 'ur' } });
  assert.equal((await device(ur, 'phone-of-ur-user')).status, 204);
  await device(out, 'phone-signed-out');
  await http(t.app, 'POST', '/v1/auth/logout', { token: out.accessToken });
  await t.owner.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [banned.userId]);
  const p = await as(boss, 'POST', '/preview', { audience: {} });
  assert.deepEqual(p.body, { people: 3, withPush: 1, unknownIds: [] });

  const body = campaign(), twice = await Promise.all([as(boss, 'POST', '', body), as(boss, 'POST', '', body)]);
  assert.deepEqual(twice.map((r) => r.status), [201, 201]);
  assert.equal(twice[0].body.id, twice[1].body.id, 'pressing send twice makes one campaign');
  await Promise.all([worker.tick(), worker.tick()]);
  await worker.tick();
  const list = (await as(boss, 'GET', '')).body;
  assert.deepEqual([list.total, list.campaigns[0].status, list.campaigns[0].recipients], [1, 'sent', 3]);
  assert.deepEqual((await inbox(en)).items.map((n: any) => n.title), ['Eid Mubarak']);
  assert.deepEqual((await inbox(ur)).items.map((n: any) => n.title), ['عید مبارک']);
  assert.deepEqual(t.push.sent.map((s) => s.device), ['phone-of-ur-user']);

  const item = (await inbox(en)).items[0];
  await http(t.app, 'POST', '/v1/me/notifications/read', { token: en.accessToken, body: { upTo: item.id } });
  assert.equal((await inbox(en)).unread, 0);
  assert.equal((await inbox(ur)).unread, 1, 'one person cannot mark another person\'s messages');
  assert.equal((await as(boss, 'GET', '')).body.campaigns[0].readBy, 1);
});

test('sending continues after the point where it stopped', async () => {
  const total = (await as(boss, 'POST', '/preview', { audience: {} })).body.people;
  const { id } = (await as(boss, 'POST', '', campaign({ title: 'Second' }))).body;
  const half = (await t.db.query(`SELECT id FROM users u WHERE status = 'active' ORDER BY id LIMIT 2`)).map((r) => r.id);
  await t.owner.query(`INSERT INTO notifications (user_id, campaign_id, kind, title) SELECT unnest($1::uuid[]), $2, 'announcement', 'Second'`, [half, id]);
  await t.owner.query(`UPDATE notification_campaigns SET status = 'sending', last_user_id = $2, recipients = 2 WHERE id = $1`, [id, half[1]]);
  await worker.tick();
  const c = (await as(boss, 'GET', '')).body.campaigns.find((x: any) => x.id === id);
  assert.deepEqual([c.status, c.recipients], ['sent', total]);
});

test('a scheduled campaign waits, and a cancelled one is never sent', async () => {
  const u = await newUser(t), later = new Date(Date.now() + 3600e3).toISOString();
  assert.equal((await as(boss, 'POST', '', campaign({ scheduledAt: '2020-01-01T00:00:00Z' }))).body.error.code, 'time_past');
  const a = (await as(boss, 'POST', '', campaign({ title: 'Later', scheduledAt: later }))).body.id, b = (await as(boss, 'POST', '', campaign({ title: 'Never', scheduledAt: later }))).body.id;
  await worker.tick();
  assert.equal((await inbox(u)).items.length, 0);
  assert.equal((await as(boss, 'POST', `/${b}/cancel`, { reason: 'wrong text' })).status, 204);
  assert.equal((await as(boss, 'POST', `/${b}/cancel`, { reason: 'wrong text' })).status, 409);
  await t.owner.query(`UPDATE notification_campaigns SET scheduled_at = now() WHERE status IN ('scheduled','cancelled')`);
  await worker.tick();
  assert.deepEqual((await inbox(u)).items.map((n: any) => n.title), ['Later']);
  assert.equal((await as(boss, 'POST', `/${a}/cancel`, { reason: 'too late now' })).status, 409);
});

test('an audience reaches only the chosen people', async () => {
  const one = await newUser(t), other = await newUser(t), id = await publicId(one);
  const count = async (audience: object) => (await as(boss, 'POST', '/preview', { audience })).body.people;
  assert.equal((await as(boss, 'POST', '', campaign({ kind: 'individual' }))).status, 400, 'an individual message needs a person');
  assert.equal((await as(boss, 'POST', '', campaign({ audience: { publicIds: [id, 5] } }))).body.error.code, 'unknown_user');
  assert.equal((await as(boss, 'POST', '', campaign({ audience: { publicId: id } }))).status, 400, 'a misspelt filter must not mean everybody');
  await as(boss, 'POST', '', campaign({ kind: 'individual', title: 'Only you', audience: { publicIds: [id] } }));
  await worker.tick();
  assert.equal((await inbox(one)).items.length, 1);
  assert.equal((await inbox(other)).items.length, 0);
  await http(t.app, 'PATCH', '/v1/me', { token: one.accessToken, body: { country: 'PK' } });
  assert.equal(await count({ country: 'PK' }), 1);
  assert.equal(await count({ country: 'PK', language: 'ur' }), 0, 'all filters must match');
  assert.equal(await count({ inactiveForDays: 30 }), 0);
  await t.owner.query(`UPDATE users SET verified_at = now() WHERE id = $1`, [other.userId]);
  assert.equal(await count({ group: 'verified' }), 1);
  for (const group of ['vip', 'svip', 'hosts', 'sellers', 'agency_owners', 'family_members']) assert.equal(await count({ group }), 0, group);
});

test('only the right role sends, with a fresh code, and it is logged', async () => {
  assert.equal((await as(support, 'GET', '')).status, 403);
  assert.equal((await as(support, 'POST', '', campaign())).status, 403);
  await t.owner.query(`UPDATE admin_sessions SET confirmed_at = now() - interval '6 minutes' WHERE admin_id = $1`, [boss.id]);
  assert.equal((await as(boss, 'POST', '', campaign())).body.error.code, 'confirmation_required');
  await t.owner.query(`UPDATE admin_sessions SET confirmed_at = now() WHERE admin_id = $1`, [boss.id]);
  const log = await http(t.app, 'GET', '/v1/admin/audit?action=notification.', { cookie: boss.cookie });
  assert.ok(log.body.some((l: any) => l.action === 'notification.cancel' && l.reason === 'wrong text'));
});

test('push: a removed app is forgotten, a fault is tried three times, old messages are not pushed', async () => {
  const gone = await newUser(t), busy = await newUser(t);
  await device(gone, 'app-was-removed'); await device(busy, 'network-is-down');
  t.push.answers.set('app-was-removed', 'gone').set('network-is-down', 'retry');
  const tries = (d: string) => t.push.sent.filter((s) => s.device === d).length;
  await as(boss, 'POST', '', campaign({ audience: { publicIds: [await publicId(gone), await publicId(busy)] } }));
  await worker.tick();
  assert.equal((await t.db.query(`SELECT 1 FROM push_devices WHERE token = 'app-was-removed'`)).length, 0);
  await worker.tick();
  assert.equal(tries('network-is-down'), 1, 'it waits before the next try');
  for (let i = 0; i < 4; i++) { await t.owner.query('UPDATE notifications SET push_at = now() WHERE push_at IS NOT NULL'); await worker.tick(); }
  assert.equal(tries('network-is-down'), 3);
  assert.equal((await inbox(busy)).items.length, 1, 'the message is in the app anyway');

  t.push.answers.clear();
  const before = t.push.sent.length;
  await t.owner.query(`INSERT INTO notifications (user_id, kind, title, created_at) VALUES ($1, 'system', 'Old', now() - interval '2 hours')`, [busy.userId]);
  await worker.tick();
  assert.equal(t.push.sent.length, before);
});

test('a phone that changes hands gets only the new person\'s messages', async () => {
  const first = await newUser(t), second = await newUser(t);
  await device(first, 'shared-phone'); await device(second, 'shared-phone');
  await as(boss, 'POST', '', campaign({ title: 'Private', audience: { publicIds: [await publicId(first)] } }));
  await worker.tick();
  assert.ok(!t.push.sent.some((s) => s.device === 'shared-phone'));
});

test('Firebase requests: signed login, right address, and each answer understood', async () => {
  const key = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const account = { project_id: 'demo-project', client_email: 'push@demo-project.iam.gserviceaccount.com', private_key: key };
  const env = { DATABASE_URL: 'x', REDIS_URL: 'x', JWT_SECRET: 'j'.repeat(40), OTP_SECRET: 'o'.repeat(40), MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64') };
  assert.throws(() => loadConfig({ ...env, FIREBASE_SERVICE_ACCOUNT: 'nonsense' }), /FIREBASE_SERVICE_ACCOUNT/);
  assert.equal(new FcmSender(loadConfig(env)).enabled, false);
  const sender = new FcmSender(loadConfig({ ...env, FIREBASE_SERVICE_ACCOUNT: Buffer.from(JSON.stringify(account)).toString('base64') }) as Config);
  const real = globalThis.fetch, calls: { url: string; init: any }[] = [];
  let answer: () => Response = () => Response.json({ name: 'ok' });
  globalThis.fetch = (async (url: string, init: any) => { calls.push({ url: String(url), init }); return String(url).includes('oauth2') ? Response.json({ access_token: 'ya29.test', expires_in: 3600 }) : answer(); }) as typeof fetch;
  try {
    const m = { id: 7, title: 'Hello', body: 'There', kind: 'support', data: { ticketId: 'abc' } };
    assert.equal(await sender.send({ id: 'install-1', idType: 'fid' }, m), 'sent');
    assert.equal(await sender.send({ id: 'token-1', idType: 'token' }, m), 'sent');
    assert.deepEqual(calls.map((c) => c.url), ['https://oauth2.googleapis.com/token', ...Array(2).fill('https://fcm.googleapis.com/v1/projects/demo-project/messages:send')], 'the login is reused');
    const [login, fid, tok] = calls;
    const claims = JSON.parse(Buffer.from(login.init.body.get('assertion').split('.')[1], 'base64url').toString());
    assert.deepEqual([claims.iss, claims.scope, claims.aud], [account.client_email, 'https://www.googleapis.com/auth/firebase.messaging', 'https://oauth2.googleapis.com/token']);
    assert.equal(fid.init.headers.authorization, 'Bearer ya29.test');
    const sent = JSON.parse(fid.init.body).message;
    assert.deepEqual([sent.fid, sent.token, sent.data], ['install-1', undefined, { ticketId: 'abc', notificationId: '7', kind: 'support' }]);
    assert.equal(JSON.parse(tok.init.body).message.token, 'token-1');
    const fail = (status: number, errorCode: string) => { answer = () => Response.json({ error: { code: status, details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode }] } }, { status }); return sender.send({ id: 'x', idType: 'fid' }, m); };
    assert.equal(await fail(404, 'UNREGISTERED'), 'gone');
    assert.equal(await fail(503, 'UNAVAILABLE'), 'retry');
    assert.equal(await fail(429, 'QUOTA_EXCEEDED'), 'retry');
    assert.equal(await fail(400, 'INVALID_ARGUMENT'), 'failed');
  } finally { globalThis.fetch = real; }
});
