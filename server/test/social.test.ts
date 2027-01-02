import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';
import { Limiter } from '../src/common/limiter.js';
import { NotificationWorker } from '../src/notifications/worker.js';
import { Live } from '../src/rooms/live.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, port: number, staff: Awaited<ReturnType<typeof newAdmin>>, moderator: typeof staff, game: typeof staff;
before(async () => {
  t = await setup(); await t.app.listen(0, '127.0.0.1'); port = (t.app.getHttpServer().address() as AddressInfo).port;
  [staff, moderator, game] = [await newAdmin(t, ['user_admin']), await newAdmin(t, ['moderator']), await newAdmin(t, ['game_admin'])];
});
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>> & { publicId: number };
const person = async (name = 'Person'): Promise<U> => {
  await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1');
  const u = await newUser(t);
  return { ...u, publicId: (await t.db.one('UPDATE profiles SET display_name = $2 FROM users u WHERE user_id = $1 AND u.id = user_id RETURNING u.public_id', [u.userId, name]))!.public_id };
};
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const no = async (u: U, code: string, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.equal(r.body?.error?.code, code, `${r.status} ${JSON.stringify(r.body)}`); };
const as = (a: typeof staff, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });
const text = (body: string, o: object = {}) => ({ body, requestId: randomUUID(), ...o });
const dm = (a: U, b: U, body: string, o: object = {}) => ok(a, 'POST', `/chats/${b.userId}/messages`, text(body, o));
const notes = async (u: U, kind: string) => (await ok(u, 'GET', '/me/notifications')).items.filter((n: any) => n.kind === kind);
const people = async (u: U, list: string) => (await ok(u, 'GET', `/me/people/${list}`)).map((x: any) => x.person.id);
const friends = async (a: U, b: U) => { await ok(a, 'PUT', `/people/${b.userId}/friend`); await ok(b, 'PUT', `/people/${a.userId}/friend`); };
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(500, 1)]);
const picture = async (u: U) => (await t.app.inject({ method: 'POST', url: '/v1/me/attachments', payload: PNG, headers: { authorization: `Bearer ${u.accessToken}`, 'content-type': 'image/png' } })).json().id as string;
const sees = async (u: U, id: string) => (await t.app.inject({ method: 'GET', url: `/v1/me/attachments/${id}`, headers: { authorization: `Bearer ${u.accessToken}` } })).statusCode;

async function phone(u: U) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/live`), events: any[] = [];
  ws.on('message', (d) => events.push(JSON.parse(String(d))));
  await new Promise((r, x) => { ws.once('open', r); ws.once('error', x); });
  ws.send(JSON.stringify({ token: u.accessToken }));
  const event = async (type: string, f: (e: any) => boolean = () => true) => {
    for (const end = Date.now() + 4000; Date.now() < end; await new Promise((r) => setTimeout(r, 20))) { const e = events.find((x) => x.type === type && f(x)); if (e) return e; }
    throw new Error(`never came: ${type} ${JSON.stringify(events)}`);
  };
  await event('ready');
  return { ws, events, event };
}

test('finding people, following and profiles that show nothing private', async () => {
  const [ali, sana] = [await person('Ali'), await person('Sana')];
  assert.deepEqual((await ok(ali, 'GET', `/people?q=${sana.publicId}`)).map((x: any) => x.person.name), ['Sana']);
  assert.equal((await ok(ali, 'GET', `/people?q=@USER${sana.publicId}`)).length, 1);
  assert.deepEqual(await ok(ali, 'GET', '/people?q=Sana'), [], 'a name is not enough');
  await Promise.all([ok(ali, 'PUT', `/people/${sana.userId}/follow`), ok(ali, 'PUT', `/people/${sana.userId}/follow`)]);
  await ok(ali, 'DELETE', `/people/${sana.userId}/follow`); await ok(ali, 'PUT', `/people/${sana.userId}/follow`);
  assert.equal((await notes(sana, 'follow')).length, 1, 'following again does not notify again');
  const p = await ok(ali, 'GET', `/people/${sana.userId}`);
  assert.deepEqual([p.followers, p.following, p.iFollow, p.followsMe, p.friendship, p.iBlocked, p.family], [1, 0, true, false, 'none', false, null]);
  assert.doesNotMatch(JSON.stringify(p), /phone|\+92|birth|email|last_?seen|gender/i);
  assert.deepEqual([await people(ali, 'following'), await people(sana, 'followers')], [[sana.userId], [ali.userId]]);
  assert.equal((await ok(sana, 'GET', '/me')).followers, 1);
  await no(ali, 'yourself', 'PUT', `/people/${ali.userId}/follow`);
  await no(ali, 'not_found', 'PUT', `/people/${randomUUID()}/friend`);
});

test('friends: ask, accept, decline, and both asking at the same moment', async () => {
  const [ali, sana, zara] = [await person('Ali'), await person('Sana'), await person('Zara')];
  assert.deepEqual(await ok(ali, 'PUT', `/people/${sana.userId}/friend`), { friendship: 'sent' });
  assert.deepEqual(await ok(ali, 'PUT', `/people/${sana.userId}/friend`), { friendship: 'sent' }, 'asking twice does not accept it');
  assert.deepEqual([await people(ali, 'sent'), await people(sana, 'received'), await people(sana, 'friends')], [[sana.userId], [ali.userId], []]);
  assert.deepEqual(await ok(sana, 'PUT', `/people/${ali.userId}/friend`), { friendship: 'friends' });
  assert.equal((await notes(ali, 'friend_accepted')).length, 1);
  const [f] = await ok(ali, 'GET', '/me/people/friends');
  assert.deepEqual([f.person.id, f.online], [sana.userId, true]);
  await ok(sana, 'DELETE', `/people/${ali.userId}/friend`);
  assert.deepEqual(await people(ali, 'friends'), []);
  await ok(zara, 'PUT', `/people/${ali.userId}/friend`); await ok(ali, 'DELETE', `/people/${zara.userId}/friend`);
  assert.deepEqual(await people(zara, 'sent'), []);
  for (let i = 0; i < 5; i++) {
    await Promise.all([ok(ali, 'PUT', `/people/${zara.userId}/friend`), ok(zara, 'PUT', `/people/${ali.userId}/friend`)]);
    assert.deepEqual([await people(ali, 'friends'), await people(zara, 'friends')], [[zara.userId], [ali.userId]]);
    await ok(ali, 'DELETE', `/people/${zara.userId}/friend`);
  }
});

test('private chat: live on both phones, stored once, read, taken back, and closed to others', async () => {
  const [ali, sana, zara] = [await person('Ali'), await person('Sana'), await person('Zara')];
  await friends(ali, sana);
  const [a, s, z] = [await phone(ali), await phone(sana), await phone(zara)];
  const again = text('السلام\u200Cعلیکم\nکیسی ہیں؟');
  const [m, same] = await Promise.all([ok(ali, 'POST', `/chats/${sana.userId}/messages`, again), ok(ali, 'POST', `/chats/${sana.userId}/messages`, again)]);
  assert.equal(m.id, same.id, 'sent twice, stored once');
  assert.equal(m.body, again.body, 'line breaks and Urdu joiners are kept');
  assert.deepEqual([(await s.event('chat')).userId, (await a.event('chat')).userId], [ali.userId, sana.userId]);
  await dm(ali, sana, 'second');
  assert.deepEqual(await ok(sana, 'GET', '/chats/unread'), { private: 2, family: 0 });
  assert.equal((await notes(sana, 'message')).length, 1, 'one notification for the chat');
  assert.ok(!JSON.stringify(await notes(sana, 'message')).includes('second'), 'and it does not show the text');
  const [c] = await ok(sana, 'GET', '/chats');
  assert.deepEqual([c.person.id, c.unread, c.last.body, c.last.mine], [ali.userId, 2, 'second', false]);
  const open = await ok(sana, 'GET', `/chats/${ali.userId}?limit=1`);
  assert.deepEqual(open.messages.map((x: any) => x.body), ['second']);
  assert.equal((await ok(sana, 'GET', `/chats/${ali.userId}?before=${open.messages[0].id}`)).messages[0].id, m.id);
  await ok(sana, 'POST', `/chats/${ali.userId}/read`, { upTo: open.messages[0].id });
  assert.deepEqual(await ok(sana, 'GET', '/chats/unread'), { private: 0, family: 0 });
  assert.equal((await a.event('chat_read')).userId, sana.userId);
  assert.ok((await ok(ali, 'GET', `/chats/${sana.userId}`)).messages.every((x: any) => x.read));
  assert.ok((await notes(sana, 'message'))[0].read, 'reading the chat also clears its notification');

  await no(sana, 'not_found', 'DELETE', `/chats/${ali.userId}/messages/${m.id}`);
  await no(zara, 'not_found', 'DELETE', `/chats/${ali.userId}/messages/${m.id}`);
  await ok(ali, 'DELETE', `/chats/${sana.userId}/messages/${m.id}`);
  assert.equal((await s.event('chat_deleted')).id, m.id);
  assert.deepEqual((await ok(sana, 'GET', `/chats/${ali.userId}`)).messages.map((x: any) => x.body), ['second']);
  assert.deepEqual((await ok(zara, 'GET', `/chats/${ali.userId}`)).messages, []);
  assert.deepEqual(z.events.map((e) => e.type), ['ready'], 'a stranger hears nothing');
  await no(ali, 'invalid_input', 'POST', `/chats/${sana.userId}/messages`, text('  \u200B '));
  await no(ali, 'not_found', 'GET', `/chats/${ali.userId}`);
  await t.app.get(Live).beat(); // personal connections and rooms are checked together
  await t.owner.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1', [zara.userId]);
  await t.app.get(Live).beat();
  for (let i = 0; z.ws.readyState !== WebSocket.CLOSED && i < 100; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(z.ws.readyState, WebSocket.CLOSED, 'signing out ends the connection');
  for (const p of [a, s]) p.ws.close();
});

test('a stranger may write three messages and no pictures until the other person answers', async () => {
  const [ali, sana] = [await person(), await person()], to = `/chats/${sana.userId}/messages`;
  assert.deepEqual([(await ok(ali, 'GET', `/chats/${sana.userId}`)).messagesLeft, (await ok(ali, 'GET', `/chats/${sana.userId}`)).picturesAllowed], [3, false]);
  await no(ali, 'pictures_later', 'POST', to, text('', { pictureId: await picture(ali) }));
  const sent = await Promise.all(Array.from({ length: 6 }, (_, i) => call(ali, 'POST', to, text(`hi ${i}`))));
  assert.deepEqual(sent.map((r) => r.status).sort(), [201, 201, 201, 403, 403, 403]);
  assert.equal(sent.find((r) => r.status === 403)!.body.error.code, 'wait_for_reply');
  await dm(sana, ali, 'salam');
  assert.equal((await ok(ali, 'GET', `/chats/${sana.userId}`)).messagesLeft, null);
  await dm(ali, sana, '', { pictureId: await picture(ali) });
});

test('voice notes: sound only, private, alone, and evidence like pictures', async () => {
  const [ali, sana, zara] = [await person(), await person(), await person()], to = `/chats/${sana.userId}/messages`;
  await friends(ali, sana);
  const send = (u: U, payload: Buffer) => t.app.inject({ method: 'POST', url: '/v1/me/voice-notes', payload, headers: { authorization: `Bearer ${u.accessToken}`, 'content-type': 'audio/mp4' } });
  const sound = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A isom', 'latin1'), Buffer.alloc(100), Buffer.from('soun mp4a', 'latin1'), Buffer.alloc(50)]);
  for (const bad of [Buffer.alloc(300), Buffer.concat([sound, Buffer.from('vide')])]) assert.equal((await send(ali, bad)).statusCode, 400);
  assert.equal((await send(ali, Buffer.alloc(1024 * 1024 + 1))).statusCode, 413);
  const id = (await send(ali, sound)).json().id as string;
  await no(ali, 'invalid_input', 'POST', to, text('', { voiceId: id }));
  await no(ali, 'invalid_input', 'POST', to, text('hi', { voiceId: id, voiceSeconds: 4 }));
  await no(ali, 'attachment_missing', 'POST', to, text('', { pictureId: id }));
  await no(ali, 'attachment_missing', 'POST', to, text('', { voiceId: await picture(ali), voiceSeconds: 4 }));
  const m = await dm(ali, sana, '', { voiceId: id, voiceSeconds: 4 });
  assert.deepEqual([m.kind, m.voiceId, m.voiceSeconds, m.pictureId], ['voice', id, 4, null]);
  assert.deepEqual([await sees(sana, id), await sees(zara, id)], [200, 404]);
  const report = await ok(sana, 'POST', '/reports', { kind: 'chat', messageId: m.id });
  const copy = (await as(moderator, 'GET', `/reports/${report.id}`)).body.evidence.messages[0];
  assert.deepEqual([copy.kind, copy.pictureId], ['voice', id]);
});

test('pictures in a chat: seen by the two people, used once, kept as evidence', async () => {
  const [ali, sana, zara] = [await person(), await person(), await person()];
  await friends(ali, sana);
  const img = await picture(ali), m = await dm(ali, sana, 'look', { pictureId: img });
  assert.deepEqual([m.kind, m.pictureId], ['image', img]);
  assert.deepEqual([await sees(ali, img), await sees(sana, img), await sees(zara, img)], [200, 200, 404]);
  await no(ali, 'attachment_missing', 'POST', `/chats/${sana.userId}/messages`, text('', { pictureId: img }));
  await no(sana, 'attachment_missing', 'POST', `/chats/${ali.userId}/messages`, text('', { pictureId: img }));
  await t.owner.query(`UPDATE attachments SET created_at = now() - interval '3 days'`);
  await t.app.get(NotificationWorker).tick();
  assert.equal(await sees(sana, img), 200, 'the clean-up of unused uploads leaves chat pictures alone');
  const image = () => t.app.inject({ method: 'GET', url: `/v1/admin/attachments/${img}`, headers: { cookie: moderator.cookie } }).then((r) => r.statusCode);
  assert.equal(await image(), 404, 'staff cannot look into private chats');
  const report = await ok(sana, 'POST', '/reports', { kind: 'chat', messageId: m.id });
  assert.equal((await as(moderator, 'GET', `/reports/${report.id}`)).body.evidence.messages[0].pictureId, img);
  assert.equal(await image(), 200);
  await ok(ali, 'DELETE', `/chats/${sana.userId}/messages/${m.id}`);
  assert.deepEqual([await sees(sana, img), await image()], [404, 200], 'gone for the other person, kept for the case');
  await ok(ali, 'DELETE', '/me');
  assert.equal(await image(), 200);
});

test('blocking ends contact in both directions and is not revealed', async () => {
  const [ali, sana] = [await person('Ali'), await person('Sana')];
  await friends(ali, sana); await ok(ali, 'PUT', `/people/${sana.userId}/follow`);
  await dm(ali, sana, 'hello');
  await ok(sana, 'PUT', `/people/${ali.userId}/block`);
  assert.deepEqual([await people(sana, 'blocked'), await people(ali, 'friends'), await people(ali, 'following')], [[ali.userId], [], []]);
  for (const [method, path, body] of [['POST', `/chats/${sana.userId}/messages`, text('why?')], ['PUT', `/people/${sana.userId}/friend`], ['PUT', `/people/${sana.userId}/follow`]] as [string, string, object?][]) await no(ali, 'contact_refused', method, path, body);
  await no(sana, 'you_blocked', 'POST', `/chats/${ali.userId}/messages`, text('hey'));
  assert.deepEqual([(await ok(sana, 'GET', '/chats')).length, (await ok(ali, 'GET', '/chats')).length, (await ok(sana, 'GET', '/chats/unread')).private], [0, 1, 0]);
  assert.doesNotMatch(JSON.stringify(await ok(ali, 'GET', `/people/${sana.userId}`)), /blockedMe/);
  const { id: room } = await ok(sana, 'POST', '/rooms', { title: 'My room', category: 'music', visibility: 'public', seatCount: 9 });
  await ok(sana, 'POST', `/rooms/${room}/join`, {});
  await no(ali, 'room_banned', 'POST', `/rooms/${room}/join`, {});
  await ok(sana, 'DELETE', `/people/${ali.userId}/block`);
  await dm(sana, ali, 'back again');
});

test('restricted accounts, blocked words, deleted accounts', async () => {
  const [ali, sana] = [await person(), await person()];
  await friends(ali, sana);
  await t.owner.query(`UPDATE app_settings SET value = '["badword"]' WHERE key = 'blocked_words'`);
  await no(ali, 'words_not_allowed', 'POST', `/chats/${sana.userId}/messages`, text('a BadWord here'));
  await no(ali, 'words_not_allowed', 'POST', '/families', { name: 'Badword family', tag: 'BAD' });
  await t.owner.query(`UPDATE app_settings SET value = '[]' WHERE key = 'blocked_words'`);
  await t.owner.query(`UPDATE users SET messaging_blocked_until = now() + interval '1 day' WHERE id = $1`, [ali.userId]);
  await no(ali, 'messaging_restricted', 'POST', `/chats/${sana.userId}/messages`, text('hi'));
  const m = await dm(sana, ali, 'my secret');
  await ok(sana, 'DELETE', '/me');
  assert.equal((await t.db.one('SELECT body FROM messages WHERE id = $1', [m.id]))!.body, '', 'the words of a deleted account are gone');
  assert.deepEqual(await people(ali, 'friends'), []);
  await no(ali, 'not_found', 'POST', `/chats/${sana.userId}/messages`, text('hi'));
});

const family = async (owner: U, o: object = {}) => (await ok(owner, 'POST', '/families', { name: `F ${randomUUID().slice(0, 8)}`, tag: 'FAM', ...o })).id as string;
const roles = async (id: string) => Object.fromEntries((await t.db.query('SELECT user_id, role FROM family_members WHERE family_id = $1', [id])).map((r) => [r.user_id, r.role]));

test('a family: create, ask, accept, invite, roles, leaving, handing over, closing', async () => {
  const [ali, sana, bilal, zara] = [await person('Ali'), await person('Sana'), await person('Bilal'), await person('Zara')];
  const name = 'Lahore Mehfil', { id, publicId } = await ok(ali, 'POST', '/families', { name, tag: 'lhr', notice: 'Khush aamdeed' });
  await no(sana, 'family_name_taken', 'POST', '/families', { name: 'LAHORE mehfil', tag: 'XX' });
  await no(ali, 'in_family', 'POST', '/families', { name: 'Second one', tag: 'XX' });
  assert.deepEqual((await ok(sana, 'GET', `/families?q=${publicId}`)).map((f: any) => [f.name, f.tag, f.members]), [[name, 'LHR', 1]]);
  assert.equal((await ok(sana, 'GET', '/families?q=lahore')).length, 1);

  assert.deepEqual(await ok(sana, 'POST', `/families/${id}/join`), { joined: false });
  await ok(sana, 'POST', `/families/${id}/join`);
  assert.equal((await notes(ali, 'family_request')).length, 1);
  assert.deepEqual((await ok(sana, 'GET', '/families/mine')).pending.map((p: any) => [p.kind, p.family.id]), [['request', id]]);
  assert.equal((await ok(ali, 'GET', `/families/${id}`)).requests, 1);
  await no(sana, 'family_elders_only', 'GET', `/families/${id}/requests`);
  await ok(ali, 'POST', `/families/${id}/requests/${sana.userId}`, { accept: true });
  await no(ali, 'family_request_gone', 'POST', `/families/${id}/requests/${sana.userId}`, { accept: true });
  assert.equal((await ok(sana, 'GET', '/families/mine')).family.myRole, 'member');
  assert.equal((await ok(bilal, 'GET', `/people/${sana.userId}`)).family.tag, 'LHR');

  await no(sana, 'family_elders_only', 'POST', `/families/${id}/invites`, { publicId: bilal.publicId });
  await ok(ali, 'POST', `/families/${id}/members/${sana.userId}`, { action: 'make_elder' });
  assert.equal((await ok(sana, 'POST', `/families/${id}/invites`, { publicId: bilal.publicId })).joined, false);
  assert.equal((await ok(bilal, 'GET', '/families/mine')).pending[0].invitedBy, 'Sana');
  await no(sana, 'family_request_gone', 'POST', `/families/${id}/requests/${bilal.userId}`, { accept: true });
  assert.deepEqual(await ok(bilal, 'POST', `/families/${id}/join`), { joined: true });
  await ok(zara, 'POST', `/families/${id}/join`);
  assert.equal((await ok(sana, 'POST', `/families/${id}/invites`, { publicId: zara.publicId })).joined, true, 'inviting somebody who asked lets them in');

  await ok(sana, 'PATCH', `/families/${id}`, { notice: 'Mehfil at 9' });
  await no(sana, 'family_owner_only', 'PATCH', `/families/${id}`, { name: 'Mine now' });
  await no(sana, 'family_owner_only', 'POST', `/families/${id}/members/${bilal.userId}`, { action: 'make_elder' });
  await no(sana, 'not_allowed_on_person', 'POST', `/families/${id}/members/${ali.userId}`, { action: 'remove' });
  await no(bilal, 'family_elders_only', 'POST', `/families/${id}/members/${zara.userId}`, { action: 'remove' });
  await ok(sana, 'POST', `/families/${id}/members/${zara.userId}`, { action: 'remove' });
  assert.deepEqual(await roles(id), { [ali.userId]: 'owner', [sana.userId]: 'elder', [bilal.userId]: 'member' });

  await no(ali, 'owner_must_hand_over', 'POST', `/families/${id}/leave`);
  await ok(ali, 'POST', `/families/${id}/members/${sana.userId}`, { action: 'make_owner' });
  assert.equal((await ok(ali, 'GET', `/families/${id}`)).owner.id, sana.userId);
  await ok(ali, 'POST', `/families/${id}/leave`);
  await no(ali, 'not_in_family', 'GET', `/families/${id}/messages`);
  await ok(sana, 'PATCH', `/families/${id}`, { joinMode: 'invite' });
  await no(zara, 'family_invite_only', 'POST', `/families/${id}/join`);
  await ok(sana, 'PATCH', `/families/${id}`, { joinMode: 'open' });
  assert.deepEqual(await ok(zara, 'POST', `/families/${id}/join`), { joined: true });
  await no(bilal, 'family_owner_only', 'DELETE', `/families/${id}`);
  await ok(sana, 'DELETE', `/families/${id}`);
  await no(bilal, 'not_found', 'GET', `/families/${id}`);
  await ok(bilal, 'POST', '/families', { name, tag: 'LHR' }); // the name is free again
  await assert.rejects(t.owner.query('DELETE FROM family_log'), /append-only/);
});

test('a family never holds more than its limit, and nobody is in two families', async () => {
  const [ali, sana] = [await person(), await person()], a = await family(ali, { joinMode: 'open' }), b = await family(sana, { joinMode: 'open' });
  assert.equal((await as(staff, 'PUT', '/families/settings', { maxMembers: 4, placesPerLevel: 2, strangerMessages: 3, reason: 'test of the limit' })).status, 204);
  const crowd: U[] = []; for (let i = 0; i < 8; i++) crowd.push(await person());
  const r = await Promise.all(crowd.map((u) => call(u, 'POST', `/families/${a}/join`)));
  assert.equal(r.filter((x) => x.status === 200).length, 3);
  assert.ok(r.filter((x) => x.status !== 200).every((x) => x.body.error.code === 'family_full'));
  const free = crowd[r.findIndex((x) => x.status !== 200)];
  await as(staff, 'PUT', '/families/settings', { maxMembers: 100, placesPerLevel: 2, strangerMessages: 3, reason: 'test of the limit' });
  const both = await Promise.all([call(free, 'POST', `/families/${a}/join`), call(free, 'POST', `/families/${b}/join`)]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
});

test('family chat: members only, from the day they joined, with unread counts', async () => {
  const [ali, sana, bilal, zara] = [await person('Ali'), await person('Sana'), await person('Bilal'), await person('Zara')], id = await family(ali, { joinMode: 'open' }), url = `/families/${id}/messages`;
  await ok(ali, 'POST', url, text('before you came'));
  for (const u of [sana, bilal]) await ok(u, 'POST', `/families/${id}/join`);
  const s = await phone(sana), out = await phone(zara), again = text('welcome');
  const m = await ok(ali, 'POST', url, again);
  assert.equal((await ok(ali, 'POST', url, again)).id, m.id);
  assert.equal((await s.event('chat')).familyId, id);
  assert.deepEqual((await ok(sana, 'GET', url)).map((x: any) => x.body), ['welcome']);
  assert.equal((await ok(ali, 'GET', url)).length, 2);
  assert.equal((await ok(sana, 'GET', '/chats/unread')).family, 1);
  await ok(sana, 'POST', `/families/${id}/read`, { upTo: 2 ** 50 });
  assert.equal((await ok(sana, 'GET', '/chats/unread')).family, 0);
  const reply = await ok(sana, 'POST', url, text('shukriya', { pictureId: await picture(sana) }));
  assert.deepEqual([await sees(bilal, reply.pictureId), await sees(zara, reply.pictureId)], [200, 404]);
  assert.equal((await ok(bilal, 'GET', '/chats/unread')).family, 2);
  await no(zara, 'not_in_family', 'GET', url); await no(zara, 'not_in_family', 'POST', url, text('hi'));
  await no(bilal, 'family_elders_only', 'DELETE', `${url}/${reply.id}`);
  await ok(ali, 'DELETE', `${url}/${reply.id}`);
  assert.equal((await s.event('chat_deleted')).id, reply.id);
  await ok(bilal, 'PUT', `/people/${ali.userId}/block`);
  assert.deepEqual((await ok(bilal, 'GET', url)).map((x: any) => x.body), [], 'nothing from somebody I blocked');
  assert.equal((await ok(bilal, 'GET', '/chats/unread')).family, 0, 'and it does not count');
  assert.equal((await ok(sana, 'POST', '/reports', { kind: 'chat', messageId: m.id })).number > 0, true);
  assert.deepEqual(out.events.map((e) => e.type), ['ready']);
  for (const p of [s, out]) p.ws.close();
});

test('the owner deletes the account: the longest-serving elder takes over, and an empty family closes', async () => {
  const [ali, sana, bilal] = [await person(), await person(), await person()], id = await family(ali, { joinMode: 'open' });
  for (const u of [bilal, sana]) await ok(u, 'POST', `/families/${id}/join`);
  await ok(ali, 'POST', `/families/${id}/members/${sana.userId}`, { action: 'make_elder' });
  await ok(ali, 'DELETE', '/me');
  assert.deepEqual(await roles(id), { [sana.userId]: 'owner', [bilal.userId]: 'member' });
  assert.equal((await ok(bilal, 'GET', `/families/${id}`)).owner.id, sana.userId);
  await ok(sana, 'DELETE', '/me'); await ok(bilal, 'DELETE', '/me');
  assert.equal((await t.db.one('SELECT status FROM families WHERE id = $1', [id]))!.status, 'closed');
});

test('administrators: search, reported families, suspend, reinstate, rename, owner, close, history', async () => {
  const [ali, sana, bilal] = [await person('Owner Ali'), await person('Sana'), await person('Bilal')], id = await family(ali, { joinMode: 'open', name: 'Trouble House', tag: 'TRB' }), url = `/families/${id}`;
  await ok(sana, 'POST', `${url}/join`); await ok(sana, 'POST', `${url}/messages`, text('private words'));
  for (const a of [game, moderator]) assert.equal((await as(a, 'GET', '/families')).status, 403);
  const { publicId } = (await as(staff, 'GET', url)).body;
  for (const q of ['trouble', 'TRB', publicId, ali.publicId, 'Owner Ali']) assert.equal((await as(staff, 'GET', `/families?q=${q}`)).body.families[0].id, id, String(q));
  assert.equal((await as(staff, 'GET', '/families?reported=true')).body.total, 0);
  await ok(bilal, 'POST', '/reports', { kind: 'family', familyId: id, details: 'Bad name' });
  assert.equal((await as(staff, 'GET', '/families?reported=true')).body.families[0].openReports, 1);
  const d = (await as(staff, 'GET', url)).body;
  assert.deepEqual([d.people.length, d.people[1].messages, d.activity.messages, d.activity.joined, d.activity.activeThisWeek, d.reports.length], [2, 1, 1, 1, 2, 1]);
  assert.ok(!JSON.stringify(d).includes('private words'), 'the chat itself is not shown');

  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'suspend' })).status, 400, 'a reason is required');
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'suspend', reason: 'insulting name' })).status, 204);
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'suspend', reason: 'insulting name' })).body.error.code, 'no_change');
  await no(sana, 'family_suspended', 'POST', `${url}/messages`, text('hello?'));
  await no(ali, 'family_suspended', 'DELETE', url);
  await no(bilal, 'not_found', 'GET', url); await no(bilal, 'family_suspended', 'POST', `${url}/join`);
  assert.equal((await ok(sana, 'GET', url)).status, 'suspended');
  assert.equal((await as(staff, 'PUT', url, { name: 'Peace House', reason: 'insulting name' })).status, 204);
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'reinstate', reason: 'name was changed' })).status, 204);
  await ok(sana, 'POST', `${url}/messages`, text('we are back'));
  assert.equal((await as(staff, 'POST', `${url}/members`, { userId: ali.userId, action: 'remove', reason: 'left the app' })).body.error.code, 'owner_must_hand_over');
  assert.equal((await as(staff, 'POST', `${url}/members`, { userId: sana.userId, action: 'make_owner', reason: 'agreed by both' })).status, 204);
  assert.equal((await as(staff, 'POST', `${url}/members`, { userId: ali.userId, action: 'remove', reason: 'agreed by both' })).status, 204);
  assert.deepEqual(await roles(id), { [sana.userId]: 'owner' });
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'close', reason: 'asked by the owner' })).status, 204);
  assert.equal((await as(staff, 'POST', `${url}/status`, { action: 'close', reason: 'asked by the owner' })).status, 404);
  assert.deepEqual((await as(staff, 'GET', url)).body.log.map((l: any) => l.action), ['closed', 'remove', 'make_owner', 'reinstated', 'edited', 'suspended', 'joined', 'created']);
  assert.deepEqual((await t.db.query(`SELECT action, reason FROM audit_logs WHERE target_type = 'family' AND target_id = $1 ORDER BY id`, [id])).map((r) => r.action), ['family.suspend', 'family.update', 'family.reinstate', 'family.make_owner', 'family.remove', 'family.close']);
  assert.equal((await notes(ali, 'family')).length, 3);
});

/** Test coins, posted straight to the ledger by the database owner. */
async function fund(u: U, coins: number) {
  await t.db.tx(async (tx) => {
    await tx.query(`INSERT INTO accounts (user_id, kind) VALUES ($1, 'purchased_coins') ON CONFLICT DO NOTHING`, [u.userId]);
    const id = (await tx.one(`INSERT INTO ledger_transactions (type, reference) VALUES ('promotion', $1) RETURNING id`, [`test:${randomUUID()}`]))!.id;
    await tx.query(`INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT $1, id, CASE WHEN user_id IS NULL THEN -$3::bigint ELSE $3 END FROM accounts WHERE (user_id = $2 AND kind = 'purchased_coins') OR kind = 'sys_coins_issued'`, [id, u.userId, coins]);
  });
}

test('family ranking: a gift counts for the family its sender was in at that moment', async () => {
  const [ali, sana, zara, far] = [await person('Ali'), await person('Sana'), await person('Zara'), await person('Far')];
  const make = async (u: U, name: string) => (await ok(u, 'POST', '/families', { name: `${name} ${u.publicId}`, tag: 'RNK', joinMode: 'open' })).id as string;
  const [lions, stars] = [await make(ali, 'Lions'), await make(zara, 'Stars')];
  await ok(sana, 'POST', `/families/${lions}/join`);
  for (const u of [ali, sana, zara]) await fund(u, 10_000_000);
  const shelf = (await ok(ali, 'GET', '/gifts')).gifts, g = shelf.find((x: any) => x.code === 'heart');
  const give = (from: U, quantity = 1) => ok(from, 'POST', '/gifts/send', { giftId: g.id, priceCoins: g.priceCoins, receiverId: far.userId, quantity, requestId: randomUUID() });
  const board = async (u: U, period = 'week') => { const r = await ok(u, 'GET', `/families/ranking?period=${period}`); return { ...r, families: r.families.filter((f: any) => [lions, stars].includes(f.id)).map((f: any) => [f.id, f.coins / g.priceCoins, f.givers]) }; };
  assert.deepEqual((await board(ali)).mine, { familyId: lions, rank: null, coins: 0 });
  assert.deepEqual((await board(ali)).families, [], 'nothing given, no place');
  assert.equal((await board(far)).mine, null);
  await give(ali); await give(sana, 2); await give(zara, 2);
  assert.deepEqual((await board(ali)).families, [[lions, 3, 2], [stars, 2, 1]]);
  // Sana changes sides: what was given for the Lions stays there, and only new gifts count for the Stars.
  await ok(sana, 'POST', `/families/${lions}/leave`);
  await give(sana, 5);
  await ok(sana, 'POST', `/families/${stars}/join`);
  assert.deepEqual((await board(ali)).families, [[lions, 3, 2], [stars, 2, 1]], 'a gift without a family counts for nobody');
  await give(sana, 2);
  const now = await board(ali);
  assert.deepEqual(now.families, [[stars, 4, 2], [lions, 3, 2]]);
  assert.equal((await ok(ali, 'GET', `/families/${lions}`)).week.coins, 3 * g.priceCoins);
  assert.equal(now.mine.rank, (await ok(ali, 'GET', `/families/${lions}`)).week.rank);
  // Weeks begin on Monday at midnight in Pakistan.
  assert.equal(new Date(now.from).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', ''), 'Mon 00:00');
  assert.equal(+new Date(now.until) - +new Date(now.from), 7 * 86_400_000);
  const month = await board(ali, 'month');
  assert.equal(new Date(month.from).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', hour: '2-digit', minute: '2-digit' }), '1, 00:00');
  // The same history moved back by a week, past the rule that history cannot change.
  const rewrite = async (...changes: [string, unknown[]][]) => {
    await t.owner.query('BEGIN'); await t.owner.query('SET LOCAL session_replication_role = replica');
    for (const [sql, args] of changes) await t.owner.query(sql, args);
    await t.owner.query('COMMIT');
  };
  await rewrite(
    [`UPDATE family_log SET at = at - interval '7 days' WHERE family_id = ANY($1)`, [[lions, stars]]],
    [`UPDATE gift_transactions SET created_at = created_at - interval '7 days' WHERE receiver_id = $1`, [far.userId]],
  );
  assert.deepEqual((await board(ali)).families, []);
  assert.deepEqual((await board(ali, 'last_week')).families, [[stars, 4, 2], [lions, 3, 2]]);
  // A reversed gift and a suspended family drop out.
  await rewrite([`UPDATE gift_transactions SET status = 'reversed' WHERE sender_id = $1 AND receiver_id = $2`, [ali.userId, far.userId]]);
  assert.equal((await as(staff, 'POST', `/families/${stars}/status`, { action: 'suspend', reason: 'Checking the ranking' })).status, 204);
  assert.deepEqual((await board(ali, 'last_week')).families, [[lions, 2, 1]]);
  const seen = await as(staff, 'GET', '/families/ranking?period=last_week');
  assert.equal(seen.status, 200); assert.ok(seen.body.families.some((f: any) => f.id === lions && f.rank >= 1));
  assert.equal((await as(moderator, 'GET', '/families/ranking')).status, 403);
  assert.equal((await call(ali, 'GET', '/families/ranking?period=year')).status, 400);
});
