import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Limiter } from '../src/common/limiter.js';
import { sniff } from '../src/content/media.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>>;
let boss: A, finance: A, content: A;
before(async () => { t = await setup(); boss = await newAdmin(t, ['super_admin']); finance = await newAdmin(t, ['finance_admin']); content = await newAdmin(t, ['content_admin']); });
after(() => t.close());

const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const by = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1${url}`, { token: u.accessToken, body });
const rid = () => randomUUID();
/** Test coins, posted straight to the ledger by the database owner. */
async function fund(u: U, coins: number) {
  await t.db.tx(async (tx) => {
    await tx.query(`INSERT INTO accounts (user_id, kind) VALUES ($1, 'purchased_coins') ON CONFLICT DO NOTHING`, [u.userId]);
    const id = (await tx.one(`INSERT INTO ledger_transactions (type, reference) VALUES ('promotion', $1) RETURNING id`, [`test:${rid()}`]))!.id;
    await tx.query(`INSERT INTO ledger_entries (transaction_id, account_id, amount) SELECT $1, id, CASE WHEN user_id IS NULL THEN -$3::bigint ELSE $3 END FROM accounts WHERE (user_id = $2 AND kind = 'purchased_coins') OR kind = 'sys_coins_issued'`, [id, u.userId, coins]);
  });
}
const wallet = async (u: U) => (await by(u, 'GET', '/me/wallet')).body;
const catalogue = async (u: U) => (await by(u, 'GET', '/gifts')).body.gifts as any[];
const send = (from: U, to: U, g: any, more: object = {}) => by(from, 'POST', '/gifts/send', { giftId: g.id, priceCoins: g.priceCoins, receiverId: to.userId, quantity: 1, requestId: rid(), ...more });
const healthy = async () => {
  assert.equal((await as(finance, 'GET', '/finance/reconciliation')).body.healthy, true);
  assert.deepEqual((await as(content, 'GET', '/golden-glory/check')).body.problems, []);
};
const gif = (frames: number, seed = 0) => Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0, seed, 0]), ...Array(frames).fill(Buffer.from([0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0])), Buffer.from([0x3b])]);
const upload = async (a: A | null, data: Buffer, type = 'image/gif') => {
  const r = await t.app.inject({ method: 'POST', url: '/v1/admin/media', payload: data, headers: { 'content-type': type, 'x-mehfil-admin': '1', ...(a && { cookie: a.cookie }) } });
  return { status: r.statusCode, body: r.json() };
};

test('a gift moves coins and earnings once, at the set share', async () => {
  const a = await newUser(t), b = await newUser(t);
  await fund(a, 5_000_000);
  const car = (await catalogue(a)).find((g) => g.code === 'car'), requestId = rid();
  const two = await Promise.all([send(a, b, car, { quantity: 2, requestId }), send(a, b, car, { quantity: 2, requestId })]);
  assert.deepEqual(two.map((r) => r.status), [200, 200]);
  assert.equal(two[0].body.id, two[1].body.id);
  assert.equal((await wallet(a)).purchasedCoins, 3_000_000);
  const got = await wallet(b);
  assert.equal(got.eligibleEarnings, 1_000_000);
  assert.equal(got.purchasedCoins, 0, 'gifts never become coins');
  const race = await Promise.all(Array.from({ length: 8 }, () => send(a, b, car)));
  assert.equal(race.filter((r) => r.status === 200).length, 3);
  assert.ok(race.filter((r) => r.status !== 200).every((r) => r.body.error.code === 'insufficient_balance'));
  assert.equal((await wallet(a)).purchasedCoins, 0);
  assert.equal((await by(b, 'GET', '/me/gifts?direction=received')).body.length, 4);
  assert.equal((await by(a, 'GET', '/me/gifts?direction=sent')).body[0].receiverEarnings, undefined);
  await healthy();
});

test('gifts that must not go through', async () => {
  const a = await newUser(t), b = await newUser(t);
  await fund(a, 1_000_000);
  const rose = (await catalogue(a)).find((g) => g.code === 'rose');
  assert.equal((await send(a, a, rose)).body.error.code, 'own_gift');
  assert.equal((await send(a, b, rose, { priceCoins: 1 })).body.error.code, 'price_changed');
  for (const quantity of [0, -1, 1.5, 10_000]) assert.equal((await send(a, b, rose, { quantity })).status, 400);
  await t.db.query('INSERT INTO user_blocks VALUES ($1, $2)', [b.userId, a.userId]);
  assert.equal((await send(a, b, rose)).body.error.code, 'blocked');
  await t.db.query('DELETE FROM user_blocks');
  const room = (await t.db.one(`INSERT INTO rooms (title, owner_id, status) VALUES ('Test', $1, 'live') RETURNING id`, [a.userId]))!.id;
  await t.db.query('INSERT INTO room_visits (room_id, user_id) VALUES ($1, $2)', [room, a.userId]);
  assert.equal((await send(a, b, rose, { roomId: room })).body.error.code, 'not_in_room');
  await t.db.query('INSERT INTO room_visits (room_id, user_id) VALUES ($1, $2)', [room, b.userId]);
  const heard: any[] = [], sub = t.app.get(Limiter).redis.duplicate();
  await sub.subscribe('mehfil:live');
  sub.on('message', (_, m) => heard.push(...JSON.parse(m)));
  const requestId = rid();
  for (let i = 0; i < 2; i++) assert.equal((await send(a, b, rose, { roomId: room, quantity: 3, requestId })).status, 200);
  assert.equal((await send(a, b, rose, { roomId: room, quantity: 9999 })).body.error.code, 'insufficient_balance');
  await new Promise((r) => setTimeout(r, 200));
  sub.disconnect();
  assert.equal(heard.length, 1, 'one event for the room, none for a repeat or a failure');
  assert.deepEqual([heard[0].roomId, heard[0].event.type, heard[0].event.gift.code, heard[0].event.quantity, heard[0].event.sender.id, heard[0].event.receiver.id], [room, 'gift', 'rose', 3, a.userId, b.userId]);
  await t.db.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [b.userId]);
  assert.equal((await send(a, b, rose)).status, 404);
});

test('ten different Golden Glory gifts, even at the same moment, complete a collection exactly once', async () => {
  const senders = await Promise.all([0, 1].map(() => newUser(t))), b = await newUser(t);
  for (const s of senders) await fund(s, 300_000_000);
  const set = (await catalogue(b)).filter((g) => g.goldenGloryPosition);
  assert.deepEqual(set.map((g) => g.priceCoins / 5e6), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const g of set.slice(0, 8)) assert.equal((await send(senders[0], b, g)).body.goldenGlory.completed, false);
  const again = await send(senders[0], b, set[0]);
  assert.deepEqual(again.body.goldenGlory, { isNew: false, collected: 8, completed: false }, 'a repeat does not count');
  assert.equal((await by(b, 'GET', `/users/${b.userId}/showcase`)).body.goldenGloryTag, false);
  const last = await Promise.all([send(senders[0], b, set[8]), send(senders[1], b, set[9])]);
  assert.deepEqual(last.map((r) => r.body.goldenGlory.completed).sort(), [false, true]);
  const show = (await by(senders[0], 'GET', `/users/${b.userId}/showcase`)).body;
  assert.equal(show.goldenGloryTag, true);
  assert.equal(show.goldenGlory.collected, 10);
  const bag = (await by(b, 'GET', '/me/bag')).body;
  assert.deepEqual(bag.map((i: any) => [i.kind, i.source, i.expiresAt]).sort(), [['badges', 'golden_glory', null], ['entrances', 'golden_glory', null], ['frames', 'golden_glory', null]]);
  for (const i of bag) assert.equal((await by(b, 'POST', `/me/bag/${i.id}`, { equipped: true })).status, 204);
  assert.equal((await by(b, 'GET', `/users/${b.userId}/showcase`)).body.wearing.length, 3);

  // Audit: the repeat is reported, and reversing gifts keeps the records honest.
  const dup = (await as(finance, 'GET', '/gifts/transactions?view=duplicates')).body;
  assert.deepEqual(dup.transactions.map((x: any) => x.id), [again.body.id]);
  const collectors = (await as(content, 'GET', '/golden-glory/collectors?complete=true')).body;
  assert.deepEqual(collectors.users.map((u: any) => u.id), [b.userId]);
  const undo = (a: A, id: string) => as(a, 'POST', `/gifts/transactions/${id}/reverse`, { reason: 'sent twice by mistake', requestId: rid() });
  assert.equal((await undo(content, again.body.id)).status, 403, 'content administrators cannot move money');
  const first = (await as(content, 'GET', `/golden-glory/users/${b.userId}`)).body.records.find((r: any) => r.giftId === set[0].id && r.countsForCollection);
  assert.equal((await undo(finance, first.id)).body.status, 'reversed');
  assert.equal((await undo(finance, first.id)).body.error.code, 'already_reversed');
  assert.equal((await by(b, 'GET', `/users/${b.userId}/showcase`)).body.goldenGloryTag, true, 'the second gift of the same kind still counts');
  await healthy();
  const ninth = await undo(finance, last[0].body.id);
  assert.equal(ninth.body.status, 'needs_approval', '45 million needs a second person');
  assert.equal((await undo(boss, last[0].body.id)).body.error.code, 'already_requested');
  const listed = (await as(finance, 'GET', '/finance/approvals')).body[0];
  assert.equal(listed.action, 'gift_reversal');
  assert.equal((await as(finance, 'POST', `/finance/approvals/${listed.id}`, { approve: true, note: 'my own' })).body.error.code, 'own_request');
  const coins = (await wallet(senders[0])).purchasedCoins;
  assert.equal((await as(boss, 'POST', `/finance/approvals/${listed.id}`, { approve: true, note: 'checked both' })).body.status, 'approved');
  assert.equal((await wallet(senders[0])).purchasedCoins, coins + 45_000_000);
  const now = (await by(b, 'GET', `/users/${b.userId}/showcase`)).body;
  assert.deepEqual([now.goldenGloryTag, now.goldenGlory.collected, now.wearing.length], [false, 9, 0]);
  await healthy();
  // Receiving it again completes the set again.
  assert.equal((await send(senders[1], b, set[8])).body.goldenGlory.completed, true);
  assert.equal((await by(b, 'GET', '/me/bag')).body.length, 3);
  await healthy();
});

test('the database itself refuses a completion, reward or price that was not earned', async () => {
  const u = await newUser(t);
  const refuse = (sql: string, args: unknown[] = []) => assert.rejects(t.db.query(sql, args), (e: any) => e.code === '23001', sql);
  await refuse('INSERT INTO golden_glory_completions (user_id) VALUES ($1)', [u.userId]);
  await refuse(`INSERT INTO inventory (user_id, badge_id, source, source_reference) SELECT $1, badge_id, 'golden_glory', 'x' FROM golden_glory_rewards`, [u.userId]);
  await refuse('DELETE FROM golden_glory_completions');
  await refuse('DELETE FROM golden_glory_collections');
  await refuse(`UPDATE gift_transactions SET status = 'reversed' WHERE status = 'completed'`);
  await refuse('UPDATE gift_transactions SET receiver_earnings = receiver_earnings + 1');
  await refuse('DELETE FROM gift_transactions');
});

test('a reversal fails when the receiver has already used the earnings', async () => {
  const a = await newUser(t), b = await newUser(t);
  await fund(a, 1_000_000);
  const car = (await catalogue(a)).find((g) => g.code === 'car'), sent = await send(a, b, car);
  assert.equal((await as(boss, 'POST', '/finance/adjustments', { userId: b.userId, account: 'eligible_earnings', amount: -400_000, reason: 'test of spending', referenceTransaction: 'TEST', requestId: rid() })).status, 200);
  const r = await as(boss, 'POST', `/gifts/transactions/${sent.body.id}/reverse`, { reason: 'dispute by sender', requestId: rid() });
  assert.equal(r.body.error.code, 'earnings_used');
  assert.equal((await wallet(a)).purchasedCoins, 0);
  await healthy();
});

test('gift settings: only a super administrator changes the share, and it applies to later gifts', async () => {
  const a = await newUser(t), b = await newUser(t), body = { receiverShareBps: 7000, sendingEnabled: true, reason: 'owner decided' };
  await fund(a, 3_000_000);
  const car = (await catalogue(a)).find((g) => g.code === 'car');
  assert.equal((await as(content, 'PUT', '/gifts/settings', body)).status, 403);
  assert.equal((await as(finance, 'PUT', '/gifts/settings', body)).status, 403);
  assert.equal((await as(boss, 'PUT', '/gifts/settings', { ...body, receiverShareBps: 10_001 })).status, 400);
  assert.equal((await as(boss, 'PUT', '/gifts/settings', body)).status, 204);
  await send(a, b, car);
  assert.equal((await wallet(b)).eligibleEarnings, 700_000);
  await as(boss, 'PUT', '/gifts/settings', { ...body, receiverShareBps: 5000, sendingEnabled: false });
  assert.equal((await send(a, b, car)).body.error.code, 'gifts_closed');
  assert.equal((await by(a, 'GET', '/gifts')).body.sendingEnabled, false);
  await as(boss, 'PUT', '/gifts/settings', { ...body, receiverShareBps: 5000 });
  assert.equal((await as(boss, 'GET', '/audit?targetId=gifts')).body[0].detail.before.sendingEnabled, false);
});

test('uploads: real images only, from content administrators only', async () => {
  assert.equal(sniff(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
  assert.equal((await upload(null, gif(1))).status, 401);
  assert.equal((await upload(finance, gif(1))).status, 403);
  assert.equal((await upload(content, Buffer.from('<html><script>alert(1)</script></html>'), 'image/png')).body.error.code, 'not_an_image');
  assert.equal((await upload(content, Buffer.concat([gif(1), Buffer.alloc(2 * 1024 * 1024)]))).body.error.code, 'too_large');
  assert.equal((await upload(content, Buffer.concat([gif(2), Buffer.alloc(8 * 1024 * 1024)]))).status, 413);
  const still = await upload(content, gif(1)), moving = await upload(content, gif(2), 'image/webp');
  assert.deepEqual([still.body.animated, moving.body.animated], [false, true]);
  assert.equal((await upload(content, gif(1))).body.url, still.body.url, 'the same file is kept once');
  const file = await t.app.inject({ method: 'GET', url: moving.body.url });
  assert.equal(file.headers['content-type'], 'image/gif', 'the type comes from the bytes');
  assert.match(String(file.headers['cache-control']), /immutable/);
  assert.equal(file.headers['x-content-type-options'], 'nosniff');
  assert.deepEqual(file.rawPayload, gif(2));
  assert.equal((await t.app.inject({ method: 'GET', url: `/v1/media/${rid()}` })).statusCode, 404);
});

test('gift administration: create, schedule, price, and the fixed Golden Glory set', async () => {
  const u = await newUser(t), still = (await upload(content, gif(1, 3))).body.url, moving = (await upload(content, gif(2, 3))).body.url;
  const body = { name: 'Attar', nameUr: 'عطر', category: 'love', priceCoins: 30_000, imageUrl: still, animationUrl: moving, animationMs: 1500, enabled: true, availableFrom: null as string | null, availableUntil: null as string | null, sortOrder: 5 };
  const bad = async (x: object, code: string) => assert.equal((await as(content, 'POST', '/gifts', { ...body, ...x })).body.error.code, code, JSON.stringify(x));
  await bad({ animationUrl: still }, 'not_animated');
  await bad({ imageUrl: `/v1/media/${rid()}` }, 'media_missing');
  await bad({ imageUrl: 'https://example.com/a.png' }, 'invalid_input');
  await bad({ category: 'golden_glory' }, 'golden_glory_fixed');
  await bad({ availableFrom: '2027-02-01T00:00:00Z', availableUntil: '2027-01-01T00:00:00Z' }, 'invalid_input');
  const made = await as(content, 'POST', '/gifts', body);
  assert.equal(made.status, 201);
  const visible = async () => (await catalogue(u)).some((g) => g.id === made.body.id);
  assert.equal(await visible(), true);
  await as(content, 'PUT', `/gifts/${made.body.id}`, { ...body, availableFrom: new Date(Date.now() + 864e5).toISOString() });
  assert.equal(await visible(), false, 'not before its date');
  assert.equal((await send(u, await newUser(t), { id: made.body.id, priceCoins: 30_000 })).status, 404);
  const list = (await as(content, 'GET', '/gifts')).body, gg = list.gifts.find((g: any) => g.goldenGloryPosition === 1);
  const { name, nameUr, category, priceCoins, animationMs, enabled, availableFrom, availableUntil, sortOrder } = gg;
  const same = { name, nameUr, category, priceCoins, animationMs, enabled, availableFrom, availableUntil, sortOrder, imageUrl: still, animationUrl: moving };
  assert.equal((await as(content, 'PUT', `/gifts/${gg.id}`, same)).status, 204);
  for (const x of [{ priceCoins: 1 }, { category: 'love' }, { availableFrom: '2027-01-01T00:00:00Z' }]) assert.equal((await as(content, 'PUT', `/gifts/${gg.id}`, { ...same, ...x })).body.error.code, 'golden_glory_fixed');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const stats = (await as(content, 'GET', `/gifts/analytics?from=${today}&to=${today}`)).body;
  const real = (await t.owner.query(`SELECT count(*)::int AS n, sum(total_coins)::text AS c FROM gift_transactions WHERE status = 'completed'`)).rows[0];
  assert.deepEqual([stats.totals.sends, String(stats.totals.coins)], [real.n, real.c]);
});

test('store: eligibility, buying, renewing and wearing', async () => {
  const u = await newUser(t);
  await fund(u, 1_000_000);
  const base = { name: 'Moon Frame', assetUrl: '', priceCoins: 100_000, durationDays: 30, eligibility: 'all', minLevel: 0, active: true };
  const add = async (x: object = {}, kind = 'frames') => (await as(content, 'POST', `/decor/${kind}`, { ...base, ...x })).body.id as string;
  const buy = (id: string, kind = 'frames', priceCoins = 100_000, requestId = rid()) => by(u, 'POST', `/store/${kind}/${id}/buy`, { priceCoins, requestId });
  const moon = await add(), star = await add({ name: 'Star', durationDays: null }), vip = await add({ name: 'VIP 3', eligibility: 'vip', minLevel: 3 }), off = await add({ name: 'Off', active: false });
  assert.equal((await as(content, 'POST', '/decor/frames', { ...base, eligibility: 'event' })).status, 400);
  assert.equal((await as(finance, 'POST', '/decor/frames', base)).status, 403);
  const one = await buy(moon), two = await Promise.all([buy(moon), buy(moon)]);
  assert.deepEqual(two.map((r) => r.body.inventoryId), [one.body.inventoryId, one.body.inventoryId], 'time is added to the same item');
  const days = (Math.max(...two.map((r) => Date.parse(r.body.expiresAt))) - Date.now()) / 864e5;
  assert.ok(days > 89.9 && days < 90.1, `${days} days`);
  assert.equal((await buy(moon, 'frames', 5)).body.error.code, 'price_changed');
  assert.equal((await buy(star)).status, 200);
  assert.equal((await buy(star)).body.error.code, 'already_owned');
  assert.equal((await buy(vip)).body.error.code, 'not_eligible');
  assert.equal((await buy(off)).status, 404);
  const reward = (await as(content, 'GET', '/decor/frames')).body.find((d: any) => d.goldenGloryReward);
  assert.equal((await buy(reward.id)).status, 404, 'the Golden Glory frame is never sold');
  assert.equal((await as(content, 'PUT', `/decor/frames/${reward.id}`, { ...base, eligibility: 'golden_glory', durationDays: null })).body.error.code, 'golden_glory_fixed');
  assert.equal((await as(content, 'PUT', `/decor/frames/${reward.id}`, { ...base, name: 'Glory', eligibility: 'golden_glory', durationDays: null, priceCoins: null })).status, 204);
  await t.owner.query(`INSERT INTO memberships (user_id, vip_level, ends_at) VALUES ($1, 2, now() + interval '1 day')`, [u.userId]);
  assert.equal((await buy(vip)).body.error.code, 'not_eligible');
  await t.owner.query(`INSERT INTO memberships (user_id, vip_level, ends_at) VALUES ($1, 3, now() + interval '1 day')`, [u.userId]);
  assert.equal((await buy(vip)).status, 200);
  assert.equal((await wallet(u)).purchasedCoins, 500_000);

  const bag = (await by(u, 'GET', '/me/bag')).body as any[], wear = (id: string, equipped = true) => by(u, 'POST', `/me/bag/${id}`, { equipped });
  assert.equal(bag.length, 3);
  for (const i of bag) assert.equal((await wear(i.id)).status, 204);
  const worn = async () => (await by(u, 'GET', `/users/${u.userId}/showcase`)).body.wearing.length;
  assert.equal(await worn(), 1, 'one frame at a time');
  const m = bag.find((i) => i.name === 'Moon Frame');
  await wear(m.id);
  await t.owner.query(`UPDATE inventory SET expires_at = now() - interval '1 second' WHERE id = $1`, [m.id]);
  assert.equal(await worn(), 0, 'an expired frame is not shown');
  assert.equal((await wear(m.id)).body.error.code, 'item_expired');
  const other = await newUser(t);
  assert.equal((await by(other, 'POST', `/me/bag/${m.id}`, { equipped: true })).status, 404);
  await healthy();
});

test('store: every kind of decoration, for 7 or 30 days or for ever, one of each kind worn', async () => {
  const u = await newUser(t);
  await fund(u, 5_000_000);
  const base = { name: 'Rose Bubble', assetUrl: '', priceCoins: 1000, durationDays: 7, moreOffers: [{ days: 30, priceCoins: 3000 }, { days: null, priceCoins: 12_000 }], eligibility: 'all', minLevel: 0, active: true };
  const buy = (kind: string, id: string, priceCoins: number, days?: number | null, requestId = rid()) => by(u, 'POST', `/store/${kind}/${id}/buy`, { priceCoins, requestId, ...(days === undefined ? {} : { days }) });
  for (const kind of ['frames', 'entrances', 'bubbles', 'banners', 'name_tags', 'mic_waves', 'backgrounds']) {
    const shop = ((await by(u, 'GET', `/store/${kind}`)).body as any[]).filter((d) => d.offers.length > 1);
    assert.ok(shop.length >= 10, `${kind}: ${shop.length}`);
    for (const d of shop.slice(0, 10)) assert.deepEqual([d.offers.map((o: any) => o.days), d.offers[0].priceCoins < d.offers[1].priceCoins && d.offers[1].priceCoins < d.offers[2].priceCoins], [[7, 30, null], true], d.name);
  }
  assert.equal((await by(u, 'GET', '/store/gifts')).status, 400, 'gifts are not in the store');
  for (const bad of [{ moreOffers: [{ days: 7, priceCoins: 5 }] }, { moreOffers: [{ days: 30, priceCoins: 0 }] }, { priceCoins: null }]) assert.equal((await as(content, 'POST', '/decor/bubbles', { ...base, ...bad })).status, 400, JSON.stringify(bad));
  const id = (await as(content, 'POST', '/decor/bubbles', base)).body.id as string, wave = (await as(content, 'POST', '/decor/mic_waves', { ...base, name: 'Test Wave' })).body.id as string;
  assert.equal((await buy('banners', id, 1000)).status, 404, 'a bubble is not sold as a banner');
  assert.equal((await buy('bubbles', id, 1000, 30)).body.error.code, 'price_changed');
  assert.equal((await buy('bubbles', id, 3000, 90)).body.error.code, 'offer_gone');
  const before = (await wallet(u)).purchasedCoins as number, r = rid();
  const same = await Promise.all([buy('bubbles', id, 3000, 30, r), buy('bubbles', id, 3000, 30, r)]);
  assert.equal(same[0].body.inventoryId, same[1].body.inventoryId);
  const week = await buy('bubbles', id, 1000, 7);
  assert.equal(week.body.inventoryId, same[0].body.inventoryId);
  assert.ok(Math.abs(Date.parse(week.body.expiresAt) - Date.now() - 37 * 864e5) < 60_000, 'time adds up');
  assert.equal((await buy('bubbles', id, 12_000, null)).body.expiresAt, null);
  assert.equal((await buy('bubbles', id, 1000)).body.error.code, 'already_owned');
  assert.equal((await wallet(u)).purchasedCoins, before - 16_000);
  assert.equal((await buy('mic_waves', wave, 1000)).status, 200);
  const other = ((await by(u, 'GET', '/store/bubbles')).body as any[]).find((d) => d.name === 'Candy Bubble');
  assert.equal((await buy('bubbles', other.id, other.priceCoins)).status, 200);
  const bag = (await by(u, 'GET', '/me/bag')).body as any[];
  assert.deepEqual(bag.map((i) => [i.kind, i.name]).sort(), [['bubbles', 'Candy Bubble'], ['bubbles', 'Rose Bubble'], ['mic_waves', 'Test Wave']]);
  for (const i of bag) assert.equal((await by(u, 'POST', `/me/bag/${i.id}`, { equipped: true })).status, 204);
  const worn = ((await by(u, 'GET', '/me/bag')).body as any[]).filter((i) => i.equipped);
  assert.deepEqual(worn.map((i) => i.kind).sort(), ['bubbles', 'mic_waves'], 'one bubble at a time, beside the wave');
  const candy = bag.find((i) => i.name === 'Candy Bubble').id;
  await by(u, 'POST', `/me/bag/${candy}`, { equipped: true });
  assert.equal((await by(u, 'GET', '/me')).body.wear.bubble, other.assetUrl);
  await by(u, 'POST', `/me/bag/${candy}`, { equipped: false });
  assert.equal((await by(u, 'GET', '/me')).body.wear.bubble, undefined);
  await healthy();
});

test('banners show by place, date and priority', async () => {
  const u = await newUser(t), imageUrl = (await upload(content, gif(1, 9))).body.url;
  const base = { placement: 'home', title: 'Eid', imageUrl, destination: '/wallet', priority: 1, active: true, startsAt: null, endsAt: null };
  const add = (x: object) => as(content, 'POST', '/banners', { ...base, ...x });
  for (const destination of ['javascript:alert(1)', '//evil.example', 'http://example.com']) assert.equal((await add({ destination })).status, 400, destination);
  assert.equal((await add({ imageUrl: '' })).status, 400);
  const eid = await add({});
  await add({ title: 'Top', priority: 9, destination: 'https://example.com/x' });
  await add({ title: 'Later', startsAt: new Date(Date.now() + 864e5).toISOString() });
  await add({ title: 'Over', endsAt: new Date(Date.now() - 1000).toISOString() });
  await add({ title: 'Elsewhere', placement: 'vip' });
  const titles = async () => (await by(u, 'GET', '/banners?placement=home')).body.map((b: any) => b.title);
  assert.deepEqual(await titles(), ['Top', 'Eid']);
  assert.equal((await as(content, 'PUT', `/banners/${eid.body.id}`, { ...base, active: false })).status, 204);
  assert.deepEqual(await titles(), ['Top']);
  assert.deepEqual((await as(content, 'GET', '/banners')).body.map((b: any) => b.state).sort(), ['ended', 'off', 'scheduled', 'showing', 'showing']);
});
