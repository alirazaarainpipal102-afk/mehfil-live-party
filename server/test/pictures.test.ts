import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { post } from '../src/ledger/ledger.js';
import { cleanPicture } from '../src/social/pictures.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
before(async () => { t = await setup(); });
after(() => t.close());
type U = Awaited<ReturnType<typeof newUser>>;

const seg = (mark: number, data: Buffer) => { const n = Buffer.alloc(2); n.writeUInt16BE(data.length + 2); return Buffer.concat([Buffer.from([0xff, mark]), n, data]); };
/** Exif in either byte order: turned as given, and a place that must never leave the server. */
const exif = (turn: number, little: boolean) => {
  const b = Buffer.alloc(26); b.write(little ? 'II' : 'MM', 0, 'latin1');
  if (little) { b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(1, 8); b.writeUInt16LE(0x0112, 10); b.writeUInt16LE(3, 12); b.writeUInt32LE(1, 14); b.writeUInt16LE(turn, 18); }
  else { b.writeUInt16BE(42, 2); b.writeUInt32BE(8, 4); b.writeUInt16BE(1, 8); b.writeUInt16BE(0x0112, 10); b.writeUInt16BE(3, 12); b.writeUInt32BE(1, 14); b.writeUInt16BE(turn, 18); }
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), b, Buffer.from('GPS 31.52N 74.35E')]);
};
const jpeg = (turn = 1, little = false) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from('JFIF\0')), seg(0xe1, exif(turn, little)), seg(0xfe, Buffer.from('secret note')), seg(0xdb, Buffer.alloc(8, 1)), seg(0xda, Buffer.from([1, 2])), Buffer.from([5, 6, 0xff, 0, 7, 0xff, 0xd9]), jpegTail]);
const jpegTail = Buffer.from('second photo GPS 31.52N');
const upload = async (u: U, payload: Buffer) => t.app.inject({ method: 'POST', url: '/v1/me/pictures', payload, headers: { authorization: `Bearer ${u.accessToken}`, 'content-type': 'image/jpeg' } });
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });

test('a photo loses where it was taken, and keeps which way is up', () => {
  for (const little of [true, false]) {
    const p = cleanPicture(jpeg(6, little))!;
    assert.ok(!p.bytes.includes('GPS') && !p.bytes.includes('secret') && p.bytes.includes('JFIF'));
    // Cleaning the result again reads the same turn from our own note.
    assert.ok(p.bytes.includes('Exif') && cleanPicture(p.bytes)!.bytes.equals(p.bytes));
  }
  assert.ok(!cleanPicture(jpeg(1))!.bytes.includes('Exif'));
  for (const bad of [Buffer.from('GIF89a' + 'x'.repeat(40)), Buffer.from('<svg onload=alert(1)>' + ' '.repeat(40)), jpeg().subarray(0, 40), Buffer.alloc(0)]) assert.equal(cleanPicture(bad), null);
});

test('profile photo and cover: only my own pictures, cleared by staff and with the account', async () => {
  const [ali, sana] = [await newUser(t), await newUser(t)];
  assert.equal((await upload(ali, Buffer.alloc(100, 1))).statusCode, 400);
  const { url } = (await upload(ali, jpeg())).json();
  const shown = await t.app.inject({ method: 'GET', url });
  assert.deepEqual([shown.statusCode, shown.headers['content-type'], shown.rawPayload.includes('GPS')], [200, 'image/jpeg', false]);
  assert.equal((await call(ali, 'PATCH', '/me', { photoUrl: url, coverUrl: url })).body.photoUrl, url);
  assert.equal((await call(sana, 'GET', `/people/${ali.userId}`)).body.coverUrl, url);
  assert.equal((await call(sana, 'PATCH', '/me', { photoUrl: url })).body.error.code, 'attachment_missing');
  assert.equal((await call(sana, 'PATCH', '/me', { photoUrl: 'https://evil.example/x.jpg' })).status, 400);

  // An old picture that is not used goes with the next upload; a used one stays.
  const spare = (await upload(ali, jpeg())).json();
  await t.owner.query(`UPDATE pictures SET created_at = now() - interval '2 days'`);
  await upload(ali, jpeg());
  assert.deepEqual([(await t.app.inject({ method: 'GET', url: spare.url })).statusCode, (await t.app.inject({ method: 'GET', url })).statusCode], [404, 200]);

  const admin = await newAdmin(t, ['user_admin']);
  assert.equal((await http(t.app, 'DELETE', `/v1/admin/users/${ali.userId}/pictures`, { cookie: admin.cookie, headers: { 'x-csrf': '1' } })).status, 204);
  assert.deepEqual([(await call(ali, 'GET', '/me')).body.photoUrl, (await t.app.inject({ method: 'GET', url })).statusCode], ['', 404]);
  assert.equal((await t.db.one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'user.pictures_removed'`))!.n, 1);
  await upload(ali, jpeg());
  assert.equal((await call(ali, 'DELETE', '/me')).status, 204);
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM pictures WHERE user_id = $1', [ali.userId]))!.n, 0);
});

test('room: cover and background, emoji, what each speaker received, newest first, gift wall', async () => {
  const [ali, sana, bilal] = [await newUser(t), await newUser(t), await newUser(t)];
  const make = async (u: U, title: string) => { const { id } = (await call(u, 'POST', '/rooms', { title, category: 'music', visibility: 'public', seatCount: 9 })).body; await call(u, 'POST', `/rooms/${id}/join`, {}); return id as string; };
  const id = await make(ali, 'Purani mehfil');
  await call(sana, 'POST', `/rooms/${id}/join`, {});
  const mine = (await upload(sana, jpeg())).json().url as string;
  assert.equal((await call(sana, 'PATCH', `/rooms/${id}`, { coverUrl: mine })).body.error.code, 'owner_only');
  await call(ali, 'POST', `/rooms/${id}/people/${sana.userId}`, { action: 'make_moderator' });
  assert.equal((await call(sana, 'PATCH', `/rooms/${id}`, { coverUrl: mine, backgroundUrl: mine })).status, 204);
  assert.equal((await call(sana, 'PATCH', `/rooms/${id}`, { title: 'Meri mehfil' })).body.error.code, 'owner_only');
  assert.equal((await call(ali, 'PATCH', `/rooms/${id}`, { backgroundUrl: mine })).body.error.code, 'attachment_missing', 'a picture of somebody else');

  assert.equal((await call(sana, 'POST', `/rooms/${id}/emoji`, { emoji: 'clap' })).status, 204);
  assert.equal((await call(sana, 'POST', `/rooms/${id}/emoji`, { emoji: '<b>' })).status, 400);
  assert.equal((await call(bilal, 'POST', `/rooms/${id}/emoji`, { emoji: 'clap' })).body.error.code, 'not_in_room');

  await call(ali, 'POST', `/rooms/${id}/seats`, { action: 'take', position: 1 });
  await t.db.tx((tx) => post(tx, { type: 'recharge', reference: `test:${randomUUID()}`, entries: [{ user: sana.userId, account: 'purchased_coins', amount: 1_000_000 }, { account: 'sys_coins_issued', amount: -1_000_000 }] }));
  const gift = (await call(sana, 'GET', '/gifts')).body.gifts.find((g: any) => g.code === 'rose');
  for (const roomId of [id, undefined]) assert.equal((await call(sana, 'POST', '/gifts/send', { giftId: gift.id, priceCoins: gift.priceCoins, receiverId: ali.userId, quantity: 5, requestId: randomUUID(), roomId })).status < 300, true);
  const received = async () => (await call(sana, 'POST', `/rooms/${id}/join`, {})).body.seats.map((s: any) => s.gifts);
  assert.deepEqual((await received()).slice(0, 2), [gift.priceCoins * 5, 0], 'only what was given in this room');
  assert.deepEqual((await call(bilal, 'GET', `/users/${ali.userId}/gifts`)).body.map((g: any) => [g.code, g.count]), [['rose', 10]]);
  await t.owner.query(`UPDATE rooms SET live_since = now() + interval '1 second' WHERE id = $1`, [id]);
  assert.equal((await received())[0], 0, 'a new opening starts at nothing');

  const fresh = await make(bilal, 'Nayi mehfil');
  await t.owner.query(`UPDATE rooms SET live_since = now() - interval '1 hour' WHERE id = $1`, [id]);
  const order = async (sort: string) => (await call(ali, 'GET', `/rooms?sort=${sort}`)).body.map((r: any) => r.id).filter((x: string) => x === id || x === fresh);
  assert.deepEqual([await order('hot'), await order('new')], [[id, fresh], [fresh, id]]);
});
