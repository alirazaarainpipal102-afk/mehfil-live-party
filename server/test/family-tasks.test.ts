import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, staff: Awaited<ReturnType<typeof newAdmin>>, finance: typeof staff;
before(async () => { t = await setup(); [staff, finance] = [await newAdmin(t, ['user_admin', 'room_admin']), await newAdmin(t, ['finance_admin'])]; });
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>>;
const person = async (): Promise<U> => { await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1'); return newUser(t); };
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const no = async (u: U, code: string, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.equal(r.body?.error?.code, code, `${r.status} ${JSON.stringify(r.body)}`); };
const as = (a: typeof staff, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });
/** An owner and members of a new family that is open to everybody. */
async function family(members: number, o: object = {}) {
  const all = [await person()], id = (await ok(all[0], 'POST', '/families', { name: `F ${randomUUID().slice(0, 12)}`, tag: 'TSK', joinMode: 'open', ...o })).id as string;
  for (let i = 0; i < members; i++) { all.push(await person()); await ok(all[i + 1], 'POST', `/families/${id}/join`); }
  return { id, url: `/families/${id}`, all };
}
const task = async (u: U, url: string, key: string) => (await ok(u, 'GET', `${url}/tasks`)).tasks.find((x: any) => x.key === key);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 10]), Buffer.alloc(8, 1), Buffer.from([0xff, 0xda, 0, 4, 1, 2, 5, 6, 0xff, 0xd9])]);
const upload = async (u: U) => (await t.app.inject({ method: 'POST', url: '/v1/me/pictures', payload: JPEG, headers: { authorization: `Bearer ${u.accessToken}`, 'content-type': 'image/jpeg' } })).json().url as string;
const shown = async (url: string) => (await t.app.inject({ method: 'GET', url })).statusCode;

test('logo: the owner puts it, it is kept, goes with the family, and staff can take it away', async () => {
  const { id, url, all: [ali, sana] } = await family(1), logo = await upload(ali), hers = await upload(sana);
  await no(ali, 'attachment_missing', 'PATCH', url, { logoUrl: hers });
  assert.equal((await call(ali, 'PATCH', url, { logoUrl: 'https://example.com/a.png' })).status, 400);
  await ok(ali, 'POST', `${url}/members/${sana.userId}`, { action: 'make_elder' });
  await no(sana, 'family_owner_only', 'PATCH', url, { logoUrl: hers });
  await ok(ali, 'PATCH', url, { logoUrl: logo });
  assert.equal((await ok(sana, 'GET', url)).logoUrl, logo);
  assert.equal((await ok(sana, 'GET', `/people/${ali.userId}`)).family.logoUrl, logo);
  // Unused pictures go after a day; this one is used.
  await t.owner.query(`UPDATE pictures SET created_at = now() - interval '2 days'`);
  await upload(ali); assert.equal(await shown(logo), 200);
  await ok(ali, 'DELETE', '/me');
  const now = await ok(sana, 'GET', url);
  assert.equal(now.owner.id, sana.userId); assert.notEqual(now.logoUrl, logo);
  assert.deepEqual([await shown(logo), await shown(now.logoUrl)], [404, 200], 'the new owner has a copy');
  assert.equal((await as(staff, 'PUT', url, { logoUrl: hers, reason: 'not allowed' })).status, 400);
  assert.equal((await as(staff, 'PUT', url, { logoUrl: '', reason: 'breaks the rules' })).status, 204);
  assert.equal((await ok(sana, 'GET', url)).logoUrl, '');
  await ok(sana, 'PATCH', url, { logoUrl: hers });
  assert.equal((await as(staff, 'DELETE', `/users/${sana.userId}/pictures`)).status, 204);
  assert.equal((await t.db.one('SELECT logo_url FROM families WHERE id = $1', [id]))!.logo_url, '');
});

test('family room: members only, opened by any member, elders look after it, and it moves with the family', async () => {
  const { id, url, all: [ali, sana, bilal] } = await family(2), guest = await person();
  await no(sana, 'family_owner_only', 'POST', `${url}/room`, {});
  await ok(ali, 'POST', `${url}/members/${sana.userId}`, { action: 'make_elder' });
  const own = (await ok(ali, 'POST', '/rooms', { title: 'My own room', category: 'music', visibility: 'public', seatCount: 9 })).id;
  const { id: room } = await ok(ali, 'POST', `${url}/room`, {});
  await no(ali, 'family_room_exists', 'POST', `${url}/room`, {});
  assert.deepEqual((await ok(ali, 'GET', '/rooms/mine')).map((r: any) => r.id), [own], 'it does not take the place of the own room');
  await no(guest, 'invite_only', 'POST', `/rooms/${room}/join`, {});
  assert.equal((await ok(bilal, 'POST', `/rooms/${room}/join`, {})).status, 'live');
  assert.deepEqual([(await ok(bilal, 'GET', url)).room.online, (await ok(bilal, 'GET', '/rooms')).some((r: any) => r.id === room), (await ok(guest, 'GET', '/rooms')).some((r: any) => r.id === room)], [1, true, false]);
  await ok(sana, 'POST', `/rooms/${room}/join`, {});
  await ok(sana, 'POST', `/rooms/${room}/people/${bilal.userId}`, { action: 'mute_chat' });
  await ok(ali, 'POST', `${url}/members/${sana.userId}`, { action: 'remove_elder' });
  await no(sana, 'moderators_only', 'POST', `/rooms/${room}/people/${bilal.userId}`, { action: 'unmute_chat' });
  const here = async () => (await t.db.query('SELECT user_id FROM room_visits WHERE room_id = $1 AND left_at IS NULL', [room])).map((r) => r.user_id);
  await ok(bilal, 'POST', `${url}/leave`);
  assert.deepEqual(await here(), [sana.userId], 'who leaves the family leaves a room for members only');
  await no(bilal, 'invite_only', 'POST', `/rooms/${room}/join`, {});
  assert.equal((await as(staff, 'PUT', `/rooms/${room}/owner`, { publicId: (await t.db.one('SELECT public_id FROM users WHERE id = $1', [bilal.userId]))!.public_id, reason: 'test of the rule' })).body.error.code, 'family_room');
  await ok(ali, 'POST', `${url}/members/${sana.userId}`, { action: 'make_owner' });
  const owners = async () => (await t.db.query(`SELECT r.owner_id, m.user_id FROM rooms r LEFT JOIN room_members m ON m.room_id = r.id AND m.role = 'owner' WHERE r.id = $1`, [room])).map((r) => [r.owner_id, r.user_id]);
  assert.deepEqual(await owners(), [[sana.userId, sana.userId]]);
  await no(ali, 'owner_only', 'PATCH', `/rooms/${room}`, { visibility: 'public' });
  await ok(sana, 'PATCH', `/rooms/${room}`, { visibility: 'public' });
  await ok(guest, 'POST', `/rooms/${room}/join`, {});
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'suspend', reason: 'being looked at' })).status, 204);
  assert.deepEqual(await here(), []);
  await no(sana, 'family_suspended', 'POST', `/rooms/${room}/join`, {});
  await as(staff, 'POST', `${url}/status`, { action: 'reinstate', reason: 'all is well' });
  await ok(sana, 'POST', `/rooms/${room}/join`, {});
  await ok(sana, 'DELETE', '/me');
  assert.deepEqual(await owners(), [[ali.userId, ali.userId]], 'the heir gets the room');
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [room]))!.status, 'idle');
  await ok(ali, 'DELETE', url);
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [room]))!.status, 'closed');
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM rooms WHERE owner_id = $1 AND status = $2', [ali.userId, 'idle']))!.n, 1);
  const alone = await family(0), last = (await ok(alone.all[0], 'POST', `${alone.url}/room`, { visibility: 'public' })).id;
  await ok(alone.all[0], 'DELETE', '/me');
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [last]))!.status, 'closed');
  assert.ok(id);
});

test('tasks: signing in, chat, room, microphone and gifts count for the family, and points are collected once', async () => {
  const { id, url, all } = await family(4), [ali, sana, bilal] = all, outsider = await person();
  await no(outsider, 'not_in_family', 'GET', `${url}/tasks`); await no(outsider, 'not_in_family', 'POST', `${url}/check-in`);
  for (const u of all.slice(0, 4)) await ok(u, 'POST', `${url}/check-in`);
  await no(ali, 'checked_in', 'POST', `${url}/check-in`);
  assert.deepEqual([(await ok(ali, 'GET', `${url}/tasks`)).checkedIn, (await ok(all[4], 'GET', `${url}/tasks`)).checkedIn], [true, false]);
  await no(ali, 'task_open', 'POST', `${url}/tasks/checkin/collect`);
  await ok(all[4], 'POST', `${url}/check-in`);
  const c = await task(ali, url, 'checkin');
  assert.deepEqual([c.done, c.goal, c.points, c.collected], [5, 5, 20, false]);
  assert.equal(new Date(c.endsAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' }), '00:00');
  assert.equal(new Date((await task(ali, url, 'gifts_week')).endsAt).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short' }), 'Mon');
  const tries = await Promise.all(all.map((u) => call(u, 'POST', `${url}/tasks/checkin/collect`)));
  assert.deepEqual(tries.map((r) => r.status).sort(), [200, 409, 409, 409, 409], 'once, also when everybody presses together');
  assert.equal((await task(ali, url, 'checkin')).collected, true);
  assert.equal((await ok(ali, 'GET', url)).points, 20);
  assert.equal((await task(ali, url, 'checkin_week')).done, 5);

  // Writing much counts one person once.
  for (let i = 0; i < 3; i++) await ok(sana, 'POST', `${url}/messages`, { body: `salaam ${i}`, requestId: randomUUID() });
  assert.equal((await task(ali, url, 'chat')).done, 1);
  const { id: room } = await ok(ali, 'POST', `${url}/room`, { visibility: 'public' });
  for (const u of [ali, sana]) await ok(u, 'POST', `/rooms/${room}/join`, {});
  await ok(outsider, 'POST', `/rooms/${room}/join`, {});
  assert.equal((await task(ali, url, 'room')).done, 2, 'guests do not count');

  // Two hours on a microphone just now, of which bilal was in the family for one.
  await t.owner.query('BEGIN'); await t.owner.query('SET LOCAL session_replication_role = replica');
  await t.owner.query(`UPDATE family_log SET at = now() - interval '1 hour' WHERE family_id = $1 AND user_id = $2`, [id, bilal.userId]);
  await t.owner.query('COMMIT');
  await t.db.query(`INSERT INTO mic_sessions (room_id, user_id, started_at, ended_at) VALUES ($1, $2, now() - interval '2 hours', now()), ($1, $3, now() - interval '2 hours', now())`, [room, bilal.userId, outsider.userId]);
  const mic = (await task(ali, url, 'mic_week')).done as number, early = (Date.now() - +new Date((await ok(ali, 'GET', '/families/ranking')).from)) / 60_000;
  assert.ok(mic >= Math.min(59, Math.floor(early)) - 1 && mic <= 61, `${mic}`);

  // Tasks and points are set by staff; a level comes at 100 points and brings two more places.
  const list = (await as(staff, 'GET', '/families/tasks')).body, set = list.map(({ per: _, ...x }: any) => (x.key === 'chat' ? { ...x, goal: 1, points: 80 } : x.key === 'mic' ? { ...x, enabled: false } : x));
  assert.equal((await as(finance, 'PUT', '/families/tasks', { tasks: set, reason: 'easier start' })).status, 403);
  assert.equal((await as(staff, 'PUT', '/families/tasks', { tasks: set })).status, 400);
  assert.equal((await as(staff, 'PUT', '/families/tasks', { tasks: set, reason: 'easier start' })).status, 204);
  assert.equal(await task(ali, url, 'mic'), undefined);
  await no(ali, 'not_found', 'POST', `${url}/tasks/mic/collect`);
  const before = await ok(ali, 'GET', url);
  assert.deepEqual([before.level, before.levelAt, before.nextAt, before.maxMembers], [1, 0, 100, 100]);
  assert.deepEqual(await ok(bilal, 'POST', `${url}/tasks/chat/collect`), { points: 100, level: 2, levelUp: true });
  const after = await ok(ali, 'GET', url);
  assert.deepEqual([after.level, after.levelAt, after.nextAt, after.maxMembers], [2, 100, 300, 102]);
  assert.ok((await ok(sana, 'GET', '/me/notifications')).items.some((n: any) => /level 2/.test(JSON.stringify(n))));
  assert.equal((await t.db.one(`SELECT count(*)::int AS n FROM ledger_transactions`))!.n, 0, 'points are never coins');

  const d = (await as(staff, 'GET', url)).body;
  assert.deepEqual([d.level, d.points, d.room.id, d.tasks.length], [2, 100, room, 6]);
  assert.equal(d.log.filter((l: any) => l.action === 'level_up').length, 1);
  await assert.rejects(t.owner.query('DELETE FROM family_task_rewards'), /append-only|not allowed|cannot/i);
  // Gifts count from the moment a person is in the family.
  const g = (await ok(ali, 'GET', '/gifts')).gifts.find((x: any) => x.code === 'heart');
  await t.db.tx(async (tx) => {
    await tx.query(`INSERT INTO accounts (user_id, kind) VALUES ($1, 'purchased_coins') ON CONFLICT DO NOTHING`, [outsider.userId]);
    const paid = (await tx.one(`INSERT INTO ledger_transactions (type, reference) VALUES ('promotion', $1) RETURNING id`, [`test:${randomUUID()}`]))!.id;
    await tx.query(`INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT $1, id, CASE WHEN user_id IS NULL THEN -$3::bigint ELSE $3 END FROM accounts WHERE (user_id = $2 AND kind = 'purchased_coins') OR kind = 'sys_coins_issued'`, [paid, outsider.userId, 1_000_000]);
  });
  const give = (quantity: number) => ok(outsider, 'POST', '/gifts/send', { giftId: g.id, priceCoins: g.priceCoins, receiverId: ali.userId, quantity, requestId: randomUUID() });
  await give(5); await ok(outsider, 'POST', `${url}/join`); await give(2);
  assert.equal((await task(ali, url, 'gifts_week')).done, 2);
  // Nobody signs in twice a day by changing family.
  await ok(bilal, 'POST', `${url}/leave`);
  const other = await family(0); await ok(bilal, 'POST', `${other.url}/join`);
  await no(bilal, 'checked_in', 'POST', `${other.url}/check-in`);
});

test('levels begin exactly at their points and end at 30', async () => {
  const at = async (p: number) => (await t.db.one('SELECT family_level($1) AS l', [p]))!.l;
  for (let l = 2; l <= 30; l++) assert.deepEqual([await at(50 * l * (l - 1) - 1), await at(50 * l * (l - 1))], [l - 1, l]);
  assert.deepEqual([await at(0), await at(9_000_000)], [1, 30]);
});
