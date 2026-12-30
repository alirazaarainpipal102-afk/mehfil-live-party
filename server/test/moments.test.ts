import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
before(async () => { t = await setup(); });
after(() => t.close());
type U = Awaited<ReturnType<typeof newUser>>;
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const make = async (u: U, body: string) => (await call(u, 'POST', '/moments', { body, requestId: randomUUID() })).body;
const ids = async (u: U, q = '') => (await call(u, 'GET', `/moments${q}`)).body.map((m: any) => m.id);

test('moments: posting once, likes, comments, following, blocks and removal', async () => {
  const [ali, sana, zara] = [await newUser(t), await newUser(t), await newUser(t)];
  const request = { body: 'آج کی محفل', requestId: randomUUID() };
  const m = (await call(ali, 'POST', '/moments', request)).body;
  assert.equal((await call(ali, 'POST', '/moments', request)).body.id, m.id);
  assert.equal((await call(ali, 'POST', '/moments', { body: '  ', requestId: randomUUID() })).status, 400);
  assert.equal((await call(ali, 'POST', '/moments', { pictureId: randomUUID(), requestId: randomUUID() })).body.error.code, 'attachment_missing');
  const own = await make(sana, 'Chai');
  assert.deepEqual([await ids(zara), await ids(zara, `?before=${own.id}`), await ids(zara, `?userId=${sana.userId}`), await ids(zara, '?from=following')], [[own.id, m.id], [m.id], [own.id], []]);
  await call(zara, 'PUT', `/people/${ali.userId}/follow`);
  assert.deepEqual(await ids(zara, '?from=following'), [m.id]);

  for (const u of [sana, sana, zara]) assert.equal((await call(u, 'PUT', `/moments/${m.id}/like`)).status, 204);
  await call(zara, 'DELETE', `/moments/${m.id}/like`);
  const c = (await call(sana, 'POST', `/moments/${m.id}/comments`, { body: 'Wah' })).body;
  const seen = (await call(sana, 'GET', `/moments/${m.id}`)).body;
  assert.deepEqual([seen.likes, seen.iLike, seen.comments, seen.person.id], [1, true, 1, ali.userId]);
  assert.deepEqual((await call(zara, 'GET', `/moments/${m.id}/comments`)).body.map((x: any) => [x.body, x.person.id]), [['Wah', sana.userId]]);
  const told = await t.db.query('SELECT kind FROM notifications WHERE user_id = $1 AND kind LIKE $2 ORDER BY kind', [ali.userId, 'moment%']);
  assert.deepEqual(told.map((n) => n.kind), ['moment_comment', 'moment_like', 'moment_like']);
  assert.equal((await call(zara, 'DELETE', `/moments/${m.id}/comments/${c.id}`)).status, 404);
  assert.equal((await call(zara, 'DELETE', `/moments/${m.id}`)).status, 404);
  assert.equal((await call(ali, 'DELETE', `/moments/${m.id}/comments/${c.id}`)).status, 204, 'the owner of the moment may remove a comment');

  await call(ali, 'PUT', `/people/${sana.userId}/block`);
  assert.deepEqual([await ids(sana), await ids(ali)], [[own.id], [m.id]]);
  assert.equal((await call(sana, 'POST', `/moments/${m.id}/comments`, { body: 'Hello' })).status, 404);
  assert.equal((await call(sana, 'PUT', `/moments/${m.id}/like`)).status, 404);
  await t.owner.query(`UPDATE users SET messaging_blocked_until = now() + interval '1 day' WHERE id = $1`, [zara.userId]);
  assert.equal((await call(zara, 'POST', '/moments', { body: 'x', requestId: randomUUID() })).body.error.code, 'messaging_restricted');
  await call(ali, 'DELETE', `/moments/${m.id}`);
  assert.deepEqual(await ids(zara), [own.id]);
});

test('a reported moment is copied into the case and can be taken down', async () => {
  const [ali, sana] = [await newUser(t), await newUser(t)], m = await make(ali, 'Something bad');
  const comment = (await call(sana, 'POST', `/moments/${m.id}/comments`, { body: 'Reply' })).body;
  const r = await call(sana, 'POST', '/reports', { kind: 'user', momentId: m.id });
  assert.equal(r.status, 201);
  assert.equal((await call(sana, 'POST', '/reports', { kind: 'user', momentId: m.id })).body.error.code, 'already_reported');
  assert.equal((await call(sana, 'POST', '/reports', { kind: 'user', commentId: comment.id })).body.error.code, 'own_account');
  const admin = await newAdmin(t, ['moderator']), other = await newAdmin(t, ['finance_admin']);
  const a = (who: typeof admin, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: who.cookie, headers: { 'x-csrf': '1' }, body });
  const seen = (await a(admin, 'GET', `/reports/${r.body.id}`)).body;
  assert.deepEqual([seen.target.id, seen.evidence.moment.what, seen.evidence.moment.body], [ali.userId, 'moment', 'Something bad']);
  assert.equal((await a(other, 'POST', `/moments/${m.id}/remove`, { reason: 'Breaks the rules' })).status, 403);
  assert.equal((await a(admin, 'POST', `/moment-comments/${comment.id}/remove`, { reason: 'Breaks the rules' })).status, 204);
  assert.equal((await a(admin, 'POST', `/moments/${m.id}/remove`, { reason: 'Breaks the rules' })).status, 204);
  assert.equal((await call(sana, 'GET', `/moments/${m.id}`)).status, 404);
  assert.deepEqual((await t.db.query(`SELECT action FROM audit_logs WHERE action LIKE '%.remove' ORDER BY id`)).map((x) => x.action), ['comment.remove', 'moment.remove']);
  await make(ali, 'Another');
  await call(ali, 'DELETE', '/me');
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM moments WHERE user_id = $1', [ali.userId]))!.n, 0);
});
