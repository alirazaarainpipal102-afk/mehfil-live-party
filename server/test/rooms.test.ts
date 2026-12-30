import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { Limiter } from '../src/common/limiter.js';
import { Live } from '../src/rooms/live.js';
import { Rooms } from '../src/rooms/rooms.service.js';
import { http, newAdmin, newUser, nextCode, setup, type T } from './helpers.js';

let t: T, port: number;
before(async () => { t = await setup(); await t.app.listen(0, '127.0.0.1'); port = (t.app.getHttpServer().address() as AddressInfo).port; });
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>> & { publicId: number };
// All test phones share one address, so its sign-in limit is cleared for each.
const person = async (): Promise<U> => { await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1'); const u = await newUser(t); return { ...u, publicId: (await t.db.one('SELECT public_id FROM users WHERE id = $1', [u.userId]))!.public_id }; };
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1/rooms${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${JSON.stringify(r.body)}`); return r.body; };
const refused = async (u: U, code: string, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.equal(r.body?.error?.code, code, `${r.status} ${JSON.stringify(r.body)}`); };
const open = async (owner: U, o: object = {}) => { const { id } = await ok(owner, 'POST', '', { title: 'Shaam ki mehfil', category: 'poetry', visibility: 'public', seatCount: 9, ...o }); await ok(owner, 'POST', `/${id}/join`, {}); return id as string; };
const seats = async (id: string) => t.db.query('SELECT position, user_id, muted, muted_by_moderator, locked FROM microphone_seats WHERE room_id = $1 ORDER BY position', [id]);
const seatOf = async (id: string, u: U) => (await seats(id)).find((s) => s.user_id === u.userId);

class Phone {
  events: any[] = [];
  closed?: number;
  private wake = () => {};
  constructor(readonly ws: WebSocket) {
    ws.on('message', (d) => { this.events.push(JSON.parse(String(d))); this.wake(); });
    ws.on('close', (c) => { this.closed = c; this.wake(); });
  }
  static async connect(token: string, roomId: string) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/live`), p = new Phone(ws);
    await new Promise((r, no) => { ws.once('open', r); ws.once('error', no); });
    ws.send(JSON.stringify({ token, roomId }));
    return p;
  }
  async until<R>(what: string, f: (p: Phone) => R | undefined | false): Promise<R> {
    const end = Date.now() + 4000;
    for (;;) {
      const r = f(this);
      if (r) return r;
      if (Date.now() > end) throw new Error(`never happened: ${what}\n${JSON.stringify(this.events.slice(-3))} ${this.closed}`);
      await new Promise<void>((d) => { this.wake = d; setTimeout(d, 200); });
    }
  }
  event(type: string, f: (e: any) => boolean = () => true) { return this.until(type, (p) => p.events.find((e) => e.type === type && f(e))); }
  /** The newest full state satisfies f. */
  state(what: string, f: (room: any) => boolean) { return this.until(what, (p) => { const r = p.events.filter((e) => e.type === 'room').at(-1)?.room; return r && f(r) && r; }); }
}
const connect = async (u: U, id: string) => { const p = await Phone.connect(u.accessToken, id); await p.event('messages'); return p; };

test('a room opens, people enter and leave, and it goes quiet when empty', async () => {
  const [ali, sana, bilal] = [await person(), await person(), await person()];
  assert.deepEqual(await ok(ali, 'GET', '/layouts'), [9, 13, 17, 25]);
  const { id, publicId } = await ok(ali, 'POST', '', { title: '  شام کی محفل ', category: 'poetry', visibility: 'public', seatCount: 25 });
  assert.equal((await seats(id)).length, 25);
  await refused(ali, 'room_exists', 'POST', '', { title: 'Second', category: 'music', visibility: 'public', seatCount: 9 });
  await refused(sana, 'room_not_open', 'POST', `/${id}/join`, {});
  const state = await ok(ali, 'POST', `/${id}/join`, {});
  assert.deepEqual([state.title, state.status, state.online, state.owner.id, state.seats.length], ['شام کی محفل', 'live', 1, ali.userId, 25]);
  await ok(sana, 'POST', `/${id}/join`, {});
  assert.deepEqual((await ok(bilal, 'GET', `?q=${publicId}`)).map((r: any) => [r.id, r.online]), [[id, 2]]);
  assert.deepEqual((await ok(sana, 'GET', `/${id}/people`)).map((p: any) => p.role), ['owner', 'member']);
  await refused(bilal, 'not_in_room', 'GET', `/${id}/people`);

  // Entering another room leaves this one.
  const other = await open(bilal);
  await ok(sana, 'POST', `/${other}/join`, {});
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM room_visits WHERE user_id = $1 AND left_at IS NULL', [sana.userId]))!.n, 1);
  await ok(ali, 'POST', `/${id}/leave`);
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [id]))!.status, 'idle');
  assert.deepEqual((await ok(sana, 'GET', `?q=${publicId}`)), []);
  assert.equal((await ok(ali, 'GET', '/mine'))[0].myRole, 'owner');
  await refused(sana, 'owner_only', 'DELETE', `/${other}`);
  await ok(bilal, 'DELETE', `/${other}`);
  await refused(sana, 'not_found', 'POST', `/${other}/join`, {});
  await ok(bilal, 'POST', '', { title: 'New one', category: 'music', visibility: 'public', seatCount: 13 });
});

test('password and invite-only rooms let in only the right people', async () => {
  const [ali, sana, bilal, zara] = [await person(), await person(), await person(), await person()];
  await refused(ali, 'password_required', 'POST', '', { title: 'Locked', category: 'music', visibility: 'password', seatCount: 9 });
  const id = await open(ali, { visibility: 'password', password: 'chai1234' });
  await refused(sana, 'wrong_room_password', 'POST', `/${id}/join`, {});
  await refused(sana, 'wrong_room_password', 'POST', `/${id}/join`, { password: 'nope' });
  await ok(sana, 'POST', `/${id}/join`, { password: 'chai1234' });
  assert.doesNotMatch(JSON.stringify([await ok(sana, 'GET', ''), await ok(sana, 'GET', `/${id}/people`), await ok(sana, 'POST', `/${id}/join`, {})]), /scrypt|password_?hash/i);
  for (let i = 0; i < 10; i++) await call(bilal, 'POST', `/${id}/join`, { password: `guess${i}` });
  assert.equal((await call(bilal, 'POST', `/${id}/join`, { password: 'chai1234' })).status, 429);

  await ok(ali, 'PATCH', `/${id}`, { visibility: 'invite' });
  assert.equal((await t.db.one('SELECT password_hash FROM rooms WHERE id = $1', [id]))!.password_hash, null);
  await refused(zara, 'invite_only', 'POST', `/${id}/join`, {});
  assert.ok(!(await ok(zara, 'GET', '')).some((r: any) => r.id === id));
  await refused(sana, 'moderators_only', 'POST', `/${id}/invites`, { publicId: zara.publicId });
  await ok(ali, 'POST', `/${id}/invites`, { publicId: zara.publicId });
  await ok(ali, 'POST', `/${id}/invites`, { publicId: zara.publicId });
  assert.equal((await t.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND kind = 'room_invite'`, [zara.userId])).length, 1);
  assert.equal((await ok(zara, 'GET', '')).find((r: any) => r.id === id).myRole, 'invited');
  await ok(zara, 'POST', `/${id}/join`, {});
});

test('microphones: free places, reserved place, moving, locking, muting', async () => {
  const [ali, sana, bilal] = [await person(), await person(), await person()], id = await open(ali);
  for (const u of [sana, bilal]) await ok(u, 'POST', `/${id}/join`, {});
  const act = (u: U, body: object) => ok(u, 'POST', `/${id}/seats`, body), no = (u: U, code: string, body: object) => refused(u, code, 'POST', `/${id}/seats`, body);
  await no(sana, 'seat_reserved', { action: 'take', position: 1 });
  await act(ali, { action: 'take', position: 1 });
  await act(sana, { action: 'take', position: 3 });
  await no(bilal, 'seat_taken', { action: 'take', position: 3 });
  await no(bilal, 'not_found', { action: 'take', position: 10 });
  await act(ali, { action: 'lock', position: 4 });
  await no(bilal, 'seat_locked', { action: 'take', position: 4 });
  await no(ali, 'seat_taken', { action: 'lock', position: 3 });
  await no(bilal, 'moderators_only', { action: 'mute_user', userId: sana.userId });
  await act(ali, { action: 'mute_user', userId: sana.userId });
  await act(sana, { action: 'take', position: 5 }); // moving does not undo a moderator's mute
  await no(sana, 'muted_by_moderator', { action: 'unmute' });
  assert.deepEqual(await seatOf(id, sana), { position: 5, user_id: sana.userId, muted: true, muted_by_moderator: true, locked: false });
  await act(ali, { action: 'unmute_user', userId: sana.userId });
  await act(sana, { action: 'mute' }); await act(sana, { action: 'unmute' });
  assert.equal((await seatOf(id, sana))!.muted, false);
  await refused(ali, 'seat_count', 'PATCH', `/${id}`, { seatCount: 10 });
  await ok(ali, 'PATCH', `/${id}`, { seatCount: 17 });
  await act(bilal, { action: 'take', position: 16 });
  await refused(ali, 'seats_busy', 'PATCH', `/${id}`, { seatCount: 13 });
  await act(ali, { action: 'remove', userId: bilal.userId });
  await ok(ali, 'PATCH', `/${id}`, { seatCount: 13 });
  assert.equal((await seats(id)).length, 13);
  await t.owner.query(`UPDATE microphone_seats SET taken_at = now() - interval '30 minutes' WHERE user_id = $1`, [sana.userId]);
  await ok(sana, 'POST', `/${id}/leave`);
  assert.equal(await seatOf(id, sana), undefined);
  const m = await t.db.one(`SELECT round(extract(epoch FROM ended_at - started_at) / 60)::int AS minutes FROM mic_sessions WHERE user_id = $1 ORDER BY id DESC LIMIT 1`, [sana.userId]);
  assert.equal(m!.minutes, 30);
});

test('twenty people reaching for one microphone: exactly one gets it', async () => {
  const ali = await person(), id = await open(ali), crowd = await Promise.all(Array.from({ length: 20 }, person));
  await Promise.all(crowd.map((u) => ok(u, 'POST', `/${id}/join`, {})));
  const r = await Promise.all(crowd.map((u) => call(u, 'POST', `/${id}/seats`, { action: 'take', position: 2 })));
  assert.deepEqual([r.filter((x) => x.status === 204).length, r.filter((x) => x.body?.error?.code === 'seat_taken').length], [1, 19]);
  // One person pressing join in two rooms at once ends up in exactly one.
  const bilal = await person(), other = await open(bilal), u = crowd[0];
  await Promise.all([id, other, id, other].map((x) => call(u, 'POST', `/${x}/join`, {})));
  assert.equal((await t.db.query('SELECT 1 FROM room_visits WHERE user_id = $1 AND left_at IS NULL', [u.userId])).length, 1);
});

test('asking for the microphone, and being invited to it', async () => {
  const [ali, sana, bilal] = [await person(), await person(), await person()], id = await open(ali, { seatPermission: 'request' });
  for (const u of [sana, bilal]) await ok(u, 'POST', `/${id}/join`, {});
  const act = (u: U, body: object) => ok(u, 'POST', `/${id}/seats`, body), no = (u: U, code: string, body: object) => refused(u, code, 'POST', `/${id}/seats`, body);
  await no(sana, 'mic_by_request', { action: 'take', position: 2 });
  await act(sana, { action: 'request' });
  await no(bilal, 'moderators_only', { action: 'accept', userId: sana.userId });
  await no(ali, 'request_gone', { action: 'accept', userId: bilal.userId });
  await act(ali, { action: 'accept', userId: sana.userId });
  assert.equal((await seatOf(id, sana))!.position, 2);
  await ok(ali, 'PATCH', `/${id}`, { seatPermission: 'moderators' });
  await no(bilal, 'mic_by_invite', { action: 'request' });
  await no(bilal, 'invite_gone', { action: 'accept_invite' });
  await act(ali, { action: 'invite', userId: bilal.userId });
  await act(bilal, { action: 'accept_invite' });
  assert.equal((await seatOf(id, bilal))!.position, 3);
  assert.equal((await t.db.query('SELECT 1 FROM mic_requests WHERE room_id = $1', [id])).length, 0);
});

test('moderators, kicks and bans follow rank', async () => {
  const [ali, sana, bilal, zara] = [await person(), await person(), await person(), await person()], id = await open(ali);
  for (const u of [sana, bilal, zara]) await ok(u, 'POST', `/${id}/join`, {});
  const act = (u: U, on: U, action: string) => ok(u, 'POST', `/${id}/people/${on.userId}`, { action }), no = (u: U, code: string, on: U, action: string) => refused(u, code, 'POST', `/${id}/people/${on.userId}`, { action });
  await no(sana, 'moderators_only', bilal, 'kick');
  await act(ali, sana, 'make_moderator'); await act(ali, bilal, 'make_moderator');
  await no(sana, 'owner_only', zara, 'make_moderator');
  await no(sana, 'not_allowed_on_person', ali, 'kick'); await no(sana, 'not_allowed_on_person', bilal, 'ban'); await no(ali, 'not_allowed_on_person', ali, 'kick');
  await ok(sana, 'PATCH', `/${id}`, { announcement: 'Khush aamdeed' });
  await refused(sana, 'owner_only', 'PATCH', `/${id}`, { title: 'Taken over' });
  await act(sana, zara, 'kick');
  await refused(zara, 'room_banned', 'POST', `/${id}/join`, {});
  assert.deepEqual((await ok(sana, 'GET', `/${id}/banned`)).map((b: any) => b.person.id), [zara.userId]);
  await act(ali, zara, 'unban');
  await ok(zara, 'POST', `/${id}/join`, {});
  await act(ali, sana, 'ban'); // a ban also takes the moderator role
  await refused(sana, 'room_banned', 'POST', `/${id}/join`, {});
});

test('chat: limits, mute, delete, and blocked words', async () => {
  const [ali, sana, bilal] = [await person(), await person(), await person()], id = await open(ali);
  await refused(sana, 'not_in_room', 'POST', `/${id}/messages`, { body: 'hi' });
  for (const u of [sana, bilal]) await ok(u, 'POST', `/${id}/join`, {});
  const m = await ok(sana, 'POST', `/${id}/messages`, { body: ' السلام علیکم ' });
  assert.deepEqual([m.body, m.sender.id], ['السلام علیکم', sana.userId]);
  assert.equal((await call(sana, 'POST', `/${id}/messages`, { body: '   ' })).status, 400);
  await refused(bilal, 'moderators_only', 'DELETE', `/${id}/messages/${m.id}`);
  await ok(ali, 'DELETE', `/${id}/messages/${m.id}`);
  await refused(ali, 'not_found', 'DELETE', `/${id}/messages/${m.id}`);
  await ok(ali, 'POST', `/${id}/people/${sana.userId}`, { action: 'mute_chat' });
  await refused(sana, 'chat_muted', 'POST', `/${id}/messages`, { body: 'hello?' });
  await t.owner.query(`UPDATE app_settings SET value = '["badword"]' WHERE key = 'blocked_words'`);
  await refused(bilal, 'words_not_allowed', 'POST', `/${id}/messages`, { body: 'a BadWord here' });
  await refused(ali, 'words_not_allowed', 'PATCH', `/${id}`, { title: 'badword room' });
  const many = await Promise.all(Array.from({ length: 20 }, () => call(bilal, 'POST', `/${id}/messages`, { body: 'spam' })));
  assert.ok(many.some((r) => r.status === 429));
});

test('phones get the state, every change, chat and removal live', async () => {
  const [ali, sana] = [await person(), await person()], id = await open(ali);
  await ok(ali, 'POST', `/${id}/messages`, { body: 'first' });
  const a = await connect(ali, id);
  assert.equal(a.events[1].messages.at(-1).body, 'first');
  await ok(sana, 'POST', `/${id}/join`, {});
  assert.equal((await a.event('joined')).person.id, sana.userId);
  await a.state('two people', (r) => r.online === 2);
  const s = await connect(sana, id);
  await ok(sana, 'POST', `/${id}/seats`, { action: 'take', position: 2 });
  for (const p of [a, s]) assert.equal((await p.state('Sana sits', (r) => r.seats[1].user)).seats[1].user.id, sana.userId);
  const m = await ok(sana, 'POST', `/${id}/messages`, { body: 'live!' });
  assert.equal((await a.event('message', (e) => e.message.id === m.id)).message.body, 'live!');
  await ok(ali, 'DELETE', `/${id}/messages/${m.id}`);
  await s.event('message_deleted', (e) => e.id === m.id);
  await Promise.all(Array.from({ length: 20 }, (_, i) => ok(sana, 'POST', `/${id}/seats`, { action: i % 2 ? 'mute' : 'unmute' })));
  await ok(sana, 'POST', `/${id}/seats`, { action: 'mute' });
  await a.state('the last change arrives', (r) => r.seats[1].muted);
  await ok(ali, 'POST', `/${id}/people/${sana.userId}`, { action: 'kick' });
  assert.equal((await s.event('left')).reason, 'kicked');
  await s.until('closed', (p) => p.closed);
  await a.state('Sana is gone', (r) => r.online === 1 && !r.seats[1].user);
  assert.ok(!a.events.some((e) => e.type === 'left'));
  await ok(ali, 'DELETE', `/${id}`);
  assert.equal((await a.event('left')).reason, 'closed');
});

test('the live connection refuses strangers', async () => {
  const [ali, sana] = [await person(), await person()], id = await open(ali), code = async (token: string, room: string) => (await Phone.connect(token, room)).until('closed', (p) => p.closed);
  assert.equal(await code('not-a-token', id), 4401);
  assert.equal(await code(sana.accessToken, id), 4403);
  assert.equal(await code(ali.accessToken, 'x'), 4400);
  await assert.rejects(new Promise((_, no) => new WebSocket(`ws://127.0.0.1:${port}/other`).once('error', no)), /404/);
  await http(t.app, 'POST', '/v1/auth/logout', { token: ali.accessToken });
  assert.equal(await code(ali.accessToken, id), 4401);
});

test('silent phones leave by themselves; connected ones stay', async () => {
  const [ali, sana] = [await person(), await person()], id = await open(ali);
  await ok(sana, 'POST', `/${id}/join`, {});
  await ok(sana, 'POST', `/${id}/seats`, { action: 'take', position: 2 });
  const a = await connect(ali, id), late = () => t.owner.query(`UPDATE room_visits SET seen_at = now() - interval '2 minutes', joined_at = now() - interval '1 hour' WHERE room_id = $1 AND left_at IS NULL`, [id]);
  await t.owner.query(`UPDATE microphone_seats SET taken_at = now() - interval '12 minutes' WHERE user_id = $1`, [sana.userId]);
  await late();
  await t.app.get(Live).beat(); // renews Ali, who is connected
  await t.app.get(Rooms).sweep();
  await a.state('Sana timed out', (r) => r.online === 1 && !r.seats[1].user);
  // Only the time until the phone went silent counts.
  assert.equal((await t.db.one(`SELECT round(extract(epoch FROM ended_at - started_at) / 60)::int AS n FROM mic_sessions WHERE user_id = $1`, [sana.userId]))!.n, 10);
  a.ws.terminate();
  await late(); await t.app.get(Rooms).sweep();
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [id]))!.status, 'idle');
});

test('voice passes: none without an Agora account, and only speakers may send sound', async () => {
  const [ali, sana] = [await person(), await person()], id = await open(ali);
  await refused(ali, 'not_configured', 'POST', `/${id}/voice`);
  const { CONFIG } = await import('../src/common/config.js'), config = t.app.get(CONFIG);
  Object.assign(config, { AGORA_APP_ID: 'a'.repeat(32), AGORA_APP_CERTIFICATE: 'b'.repeat(32) });
  try {
    await refused(sana, 'not_in_room', 'POST', `/${id}/voice`);
    await ok(ali, 'POST', `/${id}/seats`, { action: 'take', position: 1 }); await ok(sana, 'POST', `/${id}/join`, {});
    // Read back with Agora's own library: privilege 1 is entering, 2 is sending sound.
    const { AccessToken2 } = await import('agora-token/src/AccessToken2.js' as string).then((m) => m.default ?? m);
    const read = async (u: U) => { const p = await ok(u, 'POST', `/${id}/voice`), k = new AccessToken2('', '', 0, 0); assert.ok(k.from_string(p.token)); return { p, rights: Object.keys(k.services[0].__privileges) }; };
    const speaker = await read(ali), listener = await read(sana);
    assert.deepEqual([speaker.p.speaker, speaker.p.uid, speaker.p.channel, listener.p.speaker], [true, ali.publicId, id, false]);
    assert.ok(speaker.rights.includes('2') && !listener.rights.includes('2'));
    assert.doesNotMatch(JSON.stringify(speaker.p), /b{32}/);
  } finally { Object.assign(config, { AGORA_APP_ID: '', AGORA_APP_CERTIFICATE: '' }); }
});

test('administrators control rooms, with a reason and a record', async () => {
  const [ali, sana, zara] = [await person(), await person(), await person()], id = await open(ali);
  await ok(sana, 'POST', `/${id}/join`, {});
  const phone = await connect(sana, id), boss = await newAdmin(t, ['room_admin']), finance = await newAdmin(t, ['finance_admin']), reason = 'reported by users';
  const admin = async (method: string, path: string, body?: object) => { const r = await http(t.app, method, `/v1/admin/rooms${path}`, { cookie: boss.cookie, body }); assert.ok(r.status < 300, `${method} ${path} ${JSON.stringify(r.body)}`); return r.body; };
  assert.equal((await http(t.app, 'GET', '/v1/admin/rooms', { cookie: finance.cookie })).status, 403);
  assert.equal((await http(t.app, 'POST', `/v1/admin/rooms/${id}/status`, { cookie: boss.cookie, body: { action: 'lock' } })).status, 400);
  assert.equal((await admin('GET', `?q=${ali.publicId}`)).rooms[0].id, id);
  await admin('PUT', `/${id}`, { title: 'Changed', visibility: 'password', password: 'secret99', seatCount: 13, backgroundUrl: 'https://example.com/b.jpg', reason });
  await phone.state('edit arrives', (r) => r.title === 'Changed' && r.seats.length === 13);
  assert.equal((await http(t.app, 'PUT', `/v1/admin/rooms/${id}`, { cookie: boss.cookie, body: { coverUrl: 'javascript:alert(1)', reason } })).status, 400);
  await admin('POST', `/${id}/people`, { publicId: zara.publicId, action: 'make_moderator', reason });
  await admin('PUT', `/${id}/owner`, { publicId: zara.publicId, reason });
  await refused(ali, 'owner_only', 'DELETE', `/${id}`);
  const d = await admin('GET', `/${id}`);
  assert.deepEqual([d.owner.id, d.moderators.length, d.people.length], [zara.userId, 0, 2]);
  await admin('POST', `/${id}/status`, { action: 'lock', reason });
  assert.equal((await phone.event('left')).reason, 'locked');
  await refused(zara, 'room_locked', 'POST', `/${id}/join`, {});
  await refused(zara, 'room_locked', 'DELETE', `/${id}`);
  await admin('POST', `/${id}/status`, { action: 'unlock', reason });
  await ok(zara, 'POST', `/${id}/join`, {});
  await admin('POST', `/${id}/status`, { action: 'close', reason });
  await admin('POST', '', { ownerPublicId: sana.publicId, title: 'Made for Sana', category: 'music', visibility: 'public', seatCount: 17, reason });

  await admin('PUT', '/layouts', { enabled: [9, 13, 17], reason });
  assert.deepEqual(await ok(ali, 'GET', '/layouts'), [9, 13, 17]);
  const s = await admin('GET', '/settings');
  delete s.layouts;
  await admin('PUT', '/settings', { ...s, publicRoomsEnabled: false, micMinLevel: 5, blockedWords: [], reason });
  await refused(ali, 'room_type_disabled', 'POST', '', { title: 'Mine again', category: 'music', visibility: 'public', seatCount: 9 });
  await admin('PUT', '/settings', { ...s, micMinLevel: 5, blockedWords: [], reason });
  const again = await open(ali);
  await ok(zara, 'POST', `/${again}/join`, {});
  await refused(zara, 'level_too_low', 'POST', `/${again}/seats`, { action: 'take', position: 2 });

  const log = await t.db.query(`SELECT action, reason, detail FROM audit_logs WHERE admin_id = $1 AND action LIKE 'room.%' ORDER BY id`, [boss.id]);
  assert.deepEqual(log.map((l) => l.action), ['room.update', 'room.make_moderator', 'room.owner', 'room.lock', 'room.unlock', 'room.close', 'room.create', 'room.layouts', 'room.settings', 'room.settings']);
  assert.ok(log.every((l) => l.reason === reason));
  assert.doesNotMatch(JSON.stringify(log), /secret99/);
});

test('a banned or room-restricted account is taken out of its room at once', async () => {
  const [ali, sana] = [await person(), await person()], id = await open(ali);
  await ok(sana, 'POST', `/${id}/join`, {});
  const phone = await connect(sana, id), mod = await newAdmin(t, ['moderator']);
  await http(t.app, 'POST', '/v1/admin/auth/confirm', { cookie: mod.cookie, body: { code: await nextCode(t, mod.id, mod.secret) } });
  const r = await http(t.app, 'POST', `/v1/admin/users/${sana.userId}/moderation`, { cookie: mod.cookie, body: { action: 'restrict_rooms', reason: 'shouting in rooms', until: new Date(Date.now() + 3600e3).toISOString() } });
  assert.equal(r.status, 204, JSON.stringify(r.body));
  assert.equal((await phone.event('left')).reason, 'blocked');
  await refused(sana, 'rooms_restricted', 'POST', `/${id}/join`, {});
  await http(t.app, 'DELETE', '/v1/me', { token: ali.accessToken });
  assert.equal((await t.db.one('SELECT status FROM rooms WHERE id = $1', [id]))!.status, 'closed');
});
