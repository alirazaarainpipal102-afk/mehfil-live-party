import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { post } from '../src/ledger/ledger.js';
import { NotificationWorker } from '../src/notifications/worker.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, support: A, finance: A, moderator: A, roomAdmin: A, game: A;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>>;
before(async () => {
  t = await setup();
  [support, finance, moderator, roomAdmin, game] = [await newAdmin(t, ['support_admin']), await newAdmin(t, ['finance_admin']), await newAdmin(t, ['moderator']), await newAdmin(t, ['room_admin']), await newAdmin(t, ['game_admin'])];
});
after(() => t.close());
const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const me = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1${url}`, { token: u.accessToken, body });
const inbox = async (u: U) => (await me(u, 'GET', '/me/notifications')).body.items;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(400_000, 1)]);
const upload = async (u: U, payload: Buffer, type = 'image/png') => {
  const r = await t.app.inject({ method: 'POST', url: '/v1/me/attachments', payload, headers: { authorization: `Bearer ${u.accessToken}`, 'content-type': type } });
  return { status: r.statusCode, body: r.json() };
};
const image = (a: A, id: string) => t.app.inject({ method: 'GET', url: `/v1/admin/attachments/${id}`, headers: { cookie: a.cookie } });
const ticket = async (u: U, o: object = {}) => (await me(u, 'POST', '/support/tickets', { subject: 'Coins missing', category: 'recharge', message: 'I paid but got nothing.', requestId: randomUUID(), ...o })).body;
const reply = (a: A, id: string, o: object = {}) => as(a, 'POST', `/support/tickets/${id}/messages`, { message: 'Please send the receipt.', requestId: randomUUID(), ...o });

test('a ticket from question to answer', async () => {
  const u = await newUser(t), body = { subject: 'Coins missing', category: 'recharge', message: 'I paid but got nothing.', transactionReference: 'JC-77', requestId: randomUUID() };
  const [a, b] = await Promise.all([me(u, 'POST', '/support/tickets', body), me(u, 'POST', '/support/tickets', body)]);
  assert.equal(a.status, 201);
  assert.equal(a.body.id, b.body.id, 'a repeated tap makes one ticket');
  const id = a.body.id as string, status = async () => (await as(support, 'GET', `/support/tickets/${id}`)).body.status;
  assert.equal((await as(support, 'GET', `/support/tickets?q=%23${a.body.number}`)).body.total, 1);
  assert.equal((await reply(support, id, { message: 'Looks like a duplicate account', internal: true })).status, 201);
  assert.equal(await status(), 'open', 'a note does not answer the person');
  assert.equal((await reply(support, id)).status, 201);
  const seen = (await as(support, 'GET', `/support/tickets/${id}`)).body;
  assert.deepEqual([seen.status, seen.assignedToId, seen.messages.length], ['waiting_for_user', support.id, 3]);
  const mine = (await me(u, 'GET', `/support/tickets/${id}`)).body;
  assert.deepEqual(mine.messages.map((m: any) => [m.from, m.body]), [['me', 'I paid but got nothing.'], ['support', 'Please send the receipt.']], 'no internal note');
  assert.ok(!JSON.stringify(mine).includes('Admin '), 'no staff names');
  assert.equal((await inbox(u))[0].data.ticketId, id);

  await me(u, 'POST', `/support/tickets/${id}/messages`, { message: 'Here it is', requestId: randomUUID() });
  assert.equal(await status(), 'in_progress');
  await reply(support, id, { message: 'Solved.', status: 'resolved' });
  await me(u, 'POST', `/support/tickets/${id}/messages`, { message: 'Still missing', requestId: randomUUID() });
  assert.equal(await status(), 'in_progress', 'writing again reopens it');
  assert.equal((await me(u, 'POST', `/support/tickets/${id}/resolve`)).status, 204);
  await t.owner.query(`UPDATE support_tickets SET resolved_at = now() - interval '8 days' WHERE id = $1`, [id]);
  await t.app.get(NotificationWorker).tick();
  assert.equal(await status(), 'closed');
  assert.equal((await me(u, 'POST', `/support/tickets/${id}/messages`, { message: 'Hello?', requestId: randomUUID() })).body.error.code, 'ticket_closed');
  assert.equal((await reply(support, id)).body.error.code, 'ticket_closed');
});

test('tickets are private and limited', async () => {
  const u = await newUser(t), other = await newUser(t), { id } = await ticket(u);
  assert.equal((await me(other, 'GET', `/support/tickets/${id}`)).status, 404);
  assert.equal((await me(other, 'POST', `/support/tickets/${id}/messages`, { message: 'hi', requestId: randomUUID() })).status, 404);
  assert.equal((await me(other, 'POST', `/support/tickets/${id}/resolve`)).status, 404);
  assert.equal((await as(game, 'GET', '/support/tickets')).status, 403);
  assert.equal((await as(moderator, 'GET', `/support/tickets/${id}`)).status, 403);
  await Promise.all(Array.from({ length: 7 }, () => ticket(u)));
  assert.equal((await me(u, 'GET', '/support/tickets')).body.length, 5);
});

test('finance staff see a ticket only while it is escalated, with the payment it is about', async () => {
  const u = await newUser(t), order = randomUUID();
  await t.owner.query(`INSERT INTO recharge_orders (id, user_id, coins, price_paisa) VALUES ($1,$2,1000000,30000)`, [order, u.userId]);
  await t.owner.query(`INSERT INTO payments (order_id, method, provider_reference, amount_paisa) VALUES ($1,'jazzcash','JC-900',30000)`, [order]);
  const { id } = await ticket(u, { transactionReference: 'JC-900' }), url = `/support/tickets/${id}`;
  const stranger = await ticket(await newUser(t), { transactionReference: 'JC-900' });
  assert.deepEqual((await as(support, 'GET', url)).body.transaction.found.map((x: any) => [x.type, x.id, x.status]), [['recharge', order, 'pending']]);
  assert.deepEqual((await as(support, 'GET', `/support/tickets/${stranger.id}`)).body.transaction.found, [], 'another person\'s payment is not shown as theirs');
  assert.equal((await as(finance, 'GET', url)).status, 404);
  assert.equal((await reply(finance, id)).status, 404);
  assert.equal((await as(support, 'PUT', `${url}/escalation`, { escalated: true, reason: 'payment not credited' })).status, 204);
  assert.equal((await as(finance, 'GET', '/support/tickets')).body.total, 1);
  assert.equal((await reply(finance, id, { message: 'We found your payment.' })).status, 201);
  assert.equal((await as(finance, 'PUT', `${url}/assignee`, { adminId: finance.id })).status, 403);
  assert.equal((await as(support, 'PUT', `${url}/assignee`, { adminId: game.id })).body.error.code, 'not_staff');
  assert.equal((await as(support, 'PUT', `${url}/assignee`, { adminId: support.id })).status, 204);
  assert.equal((await as(finance, 'PUT', `${url}/escalation`, { escalated: false, reason: 'credited by finance' })).status, 204);
  assert.equal((await as(finance, 'GET', url)).status, 404);
  const d = (await as(support, 'GET', url)).body;
  assert.deepEqual(d.history.map((h: any) => h.action), ['support.deescalate', 'support.assign', 'support.reply', 'support.escalate']);
  assert.equal((await me(u, 'GET', url)).body.messages.length, 2, 'the reasons stay internal');
});

test('screenshots: real images only, private, used once', async () => {
  const u = await newUser(t), other = await newUser(t);
  assert.equal((await upload(u, Buffer.from('<script>alert(1)</script>'))).body.error.code, 'not_an_image');
  assert.equal((await upload(u, Buffer.alloc(3 * 1024 * 1024 + 1, 1))).status, 413);
  assert.equal((await upload(u, PNG, 'application/octet-stream')).status, 415);
  const img = (await upload(u, PNG)).body.id as string;
  assert.equal((await image(support, img)).statusCode, 404, 'nobody sees it before it is sent');
  assert.equal((await me(other, 'POST', '/support/tickets', { subject: 'Not mine', category: 'general', message: 'x', attachmentIds: [img], requestId: randomUUID() })).body.error.code, 'attachment_missing');
  const { id } = await ticket(u, { attachmentIds: [img] });
  assert.deepEqual((await as(support, 'GET', `/support/tickets/${id}`)).body.messages[0].attachmentIds, [img]);
  const r = await image(support, img);
  assert.deepEqual([r.statusCode, r.headers['content-type'], r.headers['x-content-type-options'], r.rawPayload.equals(PNG)], [200, 'image/png', 'nosniff', true]);
  for (const a of [finance, moderator]) assert.equal((await image(a, img)).statusCode, 404);
  assert.equal((await image(game, img)).statusCode, 403);
  assert.equal((await t.app.inject({ method: 'GET', url: `/v1/me/attachments/${img}`, headers: { authorization: `Bearer ${other.accessToken}` } })).statusCode, 404);
  assert.equal((await me(u, 'POST', `/support/tickets/${id}/messages`, { message: 'again', attachmentIds: [img], requestId: randomUUID() })).body.error.code, 'attachment_missing');
  const unused = (await upload(u, PNG)).body.id;
  await t.owner.query(`UPDATE attachments SET created_at = now() - interval '2 days'`);
  await t.app.get(NotificationWorker).tick();
  assert.deepEqual((await t.db.query('SELECT id FROM attachments')).map((x) => x.id), [img], `${unused} was never used and is removed`);
});

async function chat(a: U, b: U, lines: [U, string][]) {
  const [x, y] = [a.userId, b.userId].sort(), c = (await t.owner.query('INSERT INTO conversations (user_a, user_b) VALUES ($1,$2) RETURNING id', [x, y])).rows[0].id;
  const ids: number[] = [];
  for (const [who, body] of lines) ids.push(Number((await t.owner.query('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id', [c, who.userId, body])).rows[0].id));
  return ids;
}

test('a chat report keeps its own copy, and only people in the chat can report it', async () => {
  const a = await newUser(t), b = await newUser(t), outsider = await newUser(t);
  const ids = await chat(a, b, [[a, 'hello'], [b, 'an insult'], [a, 'please stop']]);
  assert.equal((await me(outsider, 'POST', '/reports', { kind: 'chat', messageId: ids[1] })).status, 404);
  assert.equal((await me(b, 'POST', '/reports', { kind: 'chat', messageId: ids[1] })).body.error.code, 'own_account');
  assert.equal((await me(a, 'POST', '/reports', { kind: 'chat' })).body.error.code, 'target_missing');
  const r = await me(a, 'POST', '/reports', { kind: 'chat', messageId: ids[1], details: 'Insulting me' });
  assert.equal(r.status, 201);
  assert.equal((await me(a, 'POST', '/reports', { kind: 'chat', messageId: ids[1] })).body.error.code, 'already_reported');
  await t.owner.query('DELETE FROM messages');
  const d = (await as(moderator, 'GET', `/reports/${r.body.id}`)).body;
  assert.equal(d.target.id, b.userId);
  assert.deepEqual(d.evidence.messages.map((m: any) => [m.body, m.reported]), [['hello', false], ['an insult', true], ['please stop', false]]);
});

test('a case: investigate, act, close, reopen, with a history nobody can change', async () => {
  const reporter = await newUser(t), bad = await newUser(t);
  const { id, number } = (await me(reporter, 'POST', '/reports', { kind: 'harassment', userId: bad.userId, details: 'Keeps insulting people' })).body, url = `/reports/${id}`;
  assert.equal((await as(game, 'GET', '/reports')).status, 403);
  assert.equal((await as(moderator, 'GET', `/reports?q=${number}&status=active&kind=harassment&assigned=nobody`)).body.total, 1);
  assert.equal((await as(moderator, 'POST', `${url}/notes`, { note: 'Asked for more details' })).status, 204);
  assert.equal((await as(moderator, 'GET', url)).body.assignedToId, moderator.id, 'whoever starts takes the case');
  const room = (await me(bad, 'POST', '/rooms', { title: 'Loud room', category: 'music', visibility: 'public', seatCount: 8 })).body.id;
  assert.equal((await me(bad, 'POST', `/rooms/${room}/join`, {})).status, 200);
  const inside = async () => (await t.db.one('SELECT count(*)::int AS n FROM room_visits WHERE user_id = $1 AND left_at IS NULL', [bad.userId]))!.n;
  assert.equal(await inside(), 1);
  assert.equal((await as(roomAdmin, 'POST', `${url}/action`, { action: 'ban', reason: 'harassment' })).status, 403, 'reviewing reports does not allow banning');
  assert.equal((await as(moderator, 'POST', `${url}/action`, { action: 'suspend', reason: 'harassment', until: new Date(Date.now() + 864e5).toISOString() })).status, 204);
  assert.equal((await me(bad, 'GET', '/me')).status, 401);
  assert.equal(await inside(), 0, 'acting from a report also takes the person out of their room');
  assert.equal((await as(moderator, 'POST', `${url}/close`, { outcome: 'action_taken', reason: 'suspended for a day' })).status, 204);
  assert.equal((await as(moderator, 'POST', `${url}/close`, { outcome: 'action_taken', reason: 'suspended for a day' })).body.error.code, 'case_closed');
  assert.equal((await as(moderator, 'POST', `${url}/action`, { action: 'ban', reason: 'harassment' })).body.error.code, 'case_closed');
  const note = (await inbox(reporter))[0];
  assert.equal(note.data.reportId, id);
  assert.ok(!note.body.includes('suspended'), 'the reporter is not told what happened to the other person');

  assert.equal((await as(moderator, 'POST', `${url}/reopen`, { reason: 'new evidence' })).status, 204);
  const d = (await as(moderator, 'GET', url)).body;
  assert.deepEqual([d.status, d.history.map((h: any) => h.action)], ['investigating', ['note', 'suspend', 'close_case', 'reopen_case']]);
  assert.deepEqual((await as(moderator, 'GET', `/users/${bad.userId}`)).body.moderation.map((m: any) => m.action), ['suspend'], 'the person\'s own page shows it too');
  await as(moderator, 'POST', `${url}/close`, { outcome: 'resolved', reason: 'all done now' });
  assert.equal((await me(reporter, 'POST', '/reports', { kind: 'harassment', userId: bad.userId })).status, 201, 'a closed case does not block a new one');
  assert.equal((await as(moderator, 'POST', `${url}/reopen`, { reason: 'once again' })).body.error.code, 'newer_case');
  for (const sql of ['DELETE FROM moderation_actions', `UPDATE moderation_actions SET reason = 'x'`]) await assert.rejects(t.owner.query(sql));
});

test('room, family, seller and payment reports', async () => {
  const u = await newUser(t), owner = await newUser(t);
  const room = (await t.owner.query(`INSERT INTO rooms (title, owner_id) VALUES ('Bad room', $1) RETURNING id`, [owner.userId])).rows[0].id;
  const family = (await t.owner.query(`INSERT INTO families (name, tag, owner_id) VALUES ('Bad family', 'BAD', $1) RETURNING id`, [owner.userId])).rows[0].id;
  const send = (body: object) => me(u, 'POST', '/reports', body);
  const r = (await send({ kind: 'room', roomId: room })).body;
  await t.owner.query('DELETE FROM rooms WHERE id = $1', [room]);
  const d = (await as(moderator, 'GET', `/reports/${r.id}`)).body;
  assert.deepEqual([d.evidence.room.title, d.target.id], ['Bad room', owner.userId], 'known even after the room is gone');
  assert.equal((await send({ kind: 'family', familyId: family })).status, 201);
  assert.equal((await send({ kind: 'seller', userId: owner.userId })).body.error.code, 'not_a_seller');
  await t.owner.query('INSERT INTO sellers (user_id) VALUES ($1)', [owner.userId]);
  assert.equal((await send({ kind: 'seller', userId: owner.userId, details: 'No coins' })).status, 201);

  const tx = await t.db.tx((x) => post(x, { type: 'adjustment', reference: 'test:pay', adminId: finance.id, reason: 'test payment', detail: { referenceTransaction: 'T-1' }, entries: [{ user: u.userId, account: 'purchased_coins', amount: 5 }, { account: 'sys_coins_issued', amount: -5 }] }));
  const pay = (await send({ kind: 'payment', transactionReference: tx, attachmentIds: [(await upload(u, PNG)).body.id] })).body;
  const boss = await newAdmin(t, ['super_admin']), p = (await as(boss, 'GET', `/reports/${pay.id}`)).body;
  assert.deepEqual([p.target, p.attachmentIds.length, p.transaction.found[0].amount], [null, 1, 5]);
  assert.equal((await image(moderator, p.attachmentIds[0])).statusCode, 200);
  assert.deepEqual((await as(moderator, 'GET', `/reports/${pay.id}`)).body.transaction.found, [], 'moderators do not see money records');
  assert.equal((await as(moderator, 'POST', `/reports/${pay.id}/action`, { action: 'ban', reason: 'no target here' })).body.error.code, 'no_target');
  assert.equal((await as(moderator, 'GET', '/reports?limit=2&page=2')).body.reports.length, 2);
});
