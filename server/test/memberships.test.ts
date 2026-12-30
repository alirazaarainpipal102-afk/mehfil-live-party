import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Limiter } from '../src/common/limiter.js';
import { migrate } from '../src/common/migrate.js';
import { post } from '../src/ledger/ledger.js';
import { MembershipJobs } from '../src/membership/memberships.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>>;
let vipAdmin: A, content: A, finance: A, userAdmin: A;
before(async () => {
  t = await setup();
  [vipAdmin, content, finance, userAdmin] = [await newAdmin(t, ['vip_admin']), await newAdmin(t, ['content_admin']), await newAdmin(t, ['finance_admin']), await newAdmin(t, ['user_admin'])];
});
after(() => t.close());

const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const by = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1${url}`, { token: u.accessToken, body });
const rid = () => randomUUID();
const ok = (r: { status: number; body: any }) => { assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const code = (r: { status: number; body: any }) => r.body?.error?.code;
const DAY = 864e5;
const person = async (coins = 0) => {
  await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1');
  const u = await newUser(t);
  if (coins) await t.db.tx((tx) => post(tx, { type: 'promotion', reference: `test:${rid()}`, entries: [{ user: u.userId, account: 'purchased_coins', amount: coins }, { account: 'sys_coins_issued', amount: -coins }] }));
  return u;
};
const coins = async (u: U) => (await by(u, 'GET', '/me/wallet')).body.purchasedCoins as number;
const BASE = { enabled: true, priceCoins: 100_000, durationDays: 30, renewable: true, renewalPriceCoins: null, renewalGraceDays: 0, requiredSpend: 0, requiresPrevious: false, frameId: null, badgeId: null, entranceId: null, bubbleId: null, privileges: {}, reason: 'automated test' };
const level = (track: string, n: number, o: object = {}) => as(vipAdmin, 'PUT', `/memberships/levels/${track}/${n}`, { ...BASE, name: `${track.toUpperCase()} ${n}`, ...o });
const buy = (u: U, track: string, n: number, priceCoins = 100_000, requestId = rid()) => by(u, 'POST', `/memberships/${track}/${n}/buy`, { priceCoins, requestId });
const offer = async (u: U, track: string, n: number) => ok(await by(u, 'GET', '/memberships'))[track].levels.find((l: any) => l.level === n);
const decor = async (kind: string, name: string) => ok(await as(content, 'POST', `/decor/${kind}`, { name, assetUrl: '', priceCoins: null, durationDays: null, eligibility: 'all', minLevel: 0, active: true })).id as string;
const bag = async (u: U) => ok(await by(u, 'GET', '/me/bag')) as any[];
const healthy = async () => {
  assert.equal(ok(await as(finance, 'GET', '/finance/reconciliation')).healthy, true);
  assert.deepEqual(ok(await as(userAdmin, 'GET', '/inventory/check')).problems, []);
};
/** Stands in for waiting: the owner of the database moves every period of a person into the past. */
async function later(u: U, days: number) {
  await t.owner.query('ALTER TABLE memberships DISABLE TRIGGER memberships_guard');
  await t.owner.query('UPDATE memberships SET starts_at = starts_at - make_interval(days => $2), ends_at = ends_at - make_interval(days => $2) WHERE user_id = $1', [u.userId, days]);
  await t.owner.query('ALTER TABLE memberships ENABLE TRIGGER memberships_guard');
  await t.owner.query(`UPDATE inventory SET expires_at = expires_at - make_interval(days => $2) WHERE user_id = $1 AND source IN ('vip', 'svip')`, [u.userId, days]);
}

test('levels start with prices that rise, and the owner can close one or change its price', async () => {
  const u = await person(1_000_000);
  const { coinsSpent, vip, svip } = ok(await by(u, 'GET', '/memberships'));
  assert.deepEqual([coinsSpent, vip.mine, vip.levels.length, svip.mine, svip.levels.length], [0, null, 10, null, 10]);
  assert.equal(new Set([...vip.emblems, ...svip.emblems].filter((e: string) => /^\/v1\/media\/[0-9a-f-]{36}$/.test(e))).size, 20, 'every level shows its own emblem');
  const levels = [...vip.levels, ...svip.levels], prices = levels.map((l: any) => l.priceCoins);
  assert.ok(prices.every((p: number, i: number) => i === 0 || p > prices[i - 1]), prices.join());
  assert.ok(levels.every((l: any) => l.durationDays === 30 && l.renewalPriceCoins === l.priceCoins * 0.8 || l.durationDays === 30 && l.renewalPriceCoins === undefined));
  for (const part of ['frame', 'entrance', 'bubble', 'badge']) assert.equal(new Set(levels.map((l: any) => l[part].assetUrl)).size, 20, `every level has its own ${part}`);
  const all = ok(await as(vipAdmin, 'GET', '/memberships/levels'));
  assert.deepEqual([all.vip.length, all.svip.length], [10, 10]);
  assert.equal(code(await level('vip', 1, { priceCoins: null })), 'price_needed');
  ok(await level('vip', 1, { enabled: false }));
  assert.equal((await buy(u, 'vip', 1)).status, 404);
  assert.equal(await coins(u), 1_000_000);
});

test('only the right administrators set levels and look into bags, and each change is logged with its reason', async () => {
  const body = { ...BASE, name: 'VIP 9', enabled: false };
  for (const a of [content, finance, userAdmin]) assert.equal((await as(a, 'PUT', '/memberships/levels/vip/9', body)).status, 403);
  assert.equal((await as(content, 'GET', '/inventory')).status, 403);
  await t.db.query(`UPDATE admin_sessions SET confirmed_at = now() - interval '10 minutes' WHERE admin_id = $1`, [vipAdmin.id]);
  assert.equal(code(await level('vip', 9)), 'confirmation_required');
  await t.db.query('UPDATE admin_sessions SET confirmed_at = now() WHERE admin_id = $1', [vipAdmin.id]);
  for (const bad of [{ reason: '' }, { priceCoins: 0 }, { priceCoins: 1.5 }, { durationDays: 0 }, { privileges: { flying: true } }, { privileges: { extraModerators: 51 } }, { eligibility: {} }, { renewable: false, renewalPriceCoins: 5 }]) {
    assert.equal((await level('vip', 9, bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal(code(await level('vip', 1, { requiresPrevious: true })), 'first_level');
  assert.equal((await level('vip', 11)).status, 400);
  assert.equal((await level('gold', 1)).status, 400);
  const glory = (await t.db.one('SELECT frame_id FROM golden_glory_rewards'))!.frame_id;
  assert.equal(code(await level('vip', 9, { frameId: glory })), 'golden_glory_fixed');
  assert.equal((await level('vip', 9, { badgeId: rid() })).status, 404);
  assert.equal((await level('vip', 9, { enabled: false, priceCoins: 777 })).status, 204);
  const log = (await t.db.one(`SELECT reason, detail FROM audit_logs WHERE action = 'membership.level_changed' AND target_id = '9'`))!;
  assert.deepEqual([log.reason, log.detail.before.price_coins, log.detail.after.priceCoins], ['automated test', 25_000_000, 777]);
});

test('joining, renewing and coming back: charged once, time added, items follow', async () => {
  const frame = await decor('frames', 'VIP One Frame'), badge = await decor('badges', 'VIP One'), entrance = await decor('entrances', 'VIP One Entrance');
  ok(await level('vip', 1, { frameId: frame, badgeId: badge, entranceId: entrance, renewalPriceCoins: 60_000, renewalGraceDays: 5, durationDays: 10 }));
  const u = await person(400_000), requestId = rid();
  assert.equal(code(await buy(u, 'vip', 1, 5)), 'price_changed');
  const twice = await Promise.all([buy(u, 'vip', 1, 100_000, requestId), buy(u, 'vip', 1, 100_000, requestId)]);
  assert.equal(ok(twice[0]).membershipId, ok(twice[1]).membershipId);
  assert.equal(await coins(u), 300_000);
  let o = await offer(u, 'vip', 1);
  assert.deepEqual([o.state, o.priceCoins, o.regularPriceCoins], ['renew', 60_000, 100_000]);
  assert.equal(code(await buy(u, 'vip', 1)), 'price_changed', 'the first price is no longer right');
  // Two different renewals at the same moment are two payments and twice the time.
  (await Promise.all([buy(u, 'vip', 1, 60_000), buy(u, 'vip', 1, 60_000)])).forEach(ok);
  o = await offer(u, 'vip', 1);
  assert.ok(Math.abs(Date.parse(o.endsAt) - Date.now() - 30 * DAY) < 60_000, o.endsAt);
  let mine = await bag(u);
  assert.equal(mine.length, 3);
  assert.ok(mine.every((i) => i.equipped && i.source === 'vip' && i.expiresAt === o.endsAt), 'one frame, badge and entrance, worn, until the membership ends');
  assert.equal(ok(await by(u, 'GET', '/me')).vipLevel, 1);
  assert.equal(ok(await by(u, 'GET', '/memberships')).coinsSpent, 220_000);

  await later(u, 32);
  assert.equal(ok(await by(u, 'GET', '/memberships')).vip.mine, null);
  assert.equal(ok(await by(u, 'GET', '/me')).vipLevel, 0);
  assert.ok((await bag(u)).every((i) => i.expired && !i.equipped));
  assert.equal((await offer(u, 'vip', 1)).priceCoins, 60_000, 'two days after the end the renewal price still counts');
  ok(await buy(u, 'vip', 1, 60_000));
  mine = await bag(u);
  assert.equal(mine.filter((i) => i.equipped).length, 3);
  await later(u, 16);
  assert.deepEqual([(await offer(u, 'vip', 1)).state, (await offer(u, 'vip', 1)).priceCoins], ['open', 100_000], 'after the grace days it is a new start');
  await healthy();
});

test('a higher level starts at once, the lower one cannot be bought, and wardrobe choices are kept', async () => {
  const [f2, b2, b3, own] = [await decor('frames', 'Two'), await decor('badges', 'Two'), await decor('badges', 'Three'), ok(await as(content, 'POST', '/decor/frames', { name: 'My own', assetUrl: '', priceCoins: 1000, durationDays: null, eligibility: 'all', minLevel: 0, active: true })).id];
  ok(await level('vip', 2, { frameId: f2, badgeId: b2 }));
  ok(await level('vip', 3, { frameId: f2, badgeId: b3, priceCoins: 200_000, durationDays: 5 }));
  const u = await person(1_000_000);
  ok(await buy(u, 'vip', 2));
  const before = (await offer(u, 'vip', 2)).endsAt;
  ok(await buy(u, 'vip', 3, 200_000));
  const both = ok(await by(u, 'GET', '/memberships')).vip;
  assert.equal(both.mine.level, 3);
  assert.deepEqual(both.levels.filter((l: any) => l.level < 3).map((l: any) => l.state), ['lower', 'lower']);
  assert.equal(code(await buy(u, 'vip', 2)), 'lower_level');
  let items = await bag(u);
  assert.deepEqual(items.filter((i) => i.equipped).map((i) => i.name).sort(), ['Three', 'Two'], 'the new badge replaces the old one');
  assert.equal(items.find((i) => i.kind === 'frames').expiresAt, before, 'a shorter level never shortens an item');
  // A frame the person chose stays on when they renew.
  ok(await by(u, 'POST', `/store/frames/${own}/buy`, { priceCoins: 1000, requestId: rid() }));
  const mineId = (await bag(u)).find((i) => i.name === 'My own').id;
  ok(await by(u, 'POST', `/me/bag/${mineId}`, { equipped: true }));
  ok(await buy(u, 'vip', 3, 200_000));
  items = await bag(u);
  assert.deepEqual(items.filter((i) => i.equipped && i.kind === 'frames').map((i) => i.name), ['My own']);
  await later(u, 11);
  assert.equal(ok(await by(u, 'GET', '/memberships')).vip.mine.level, 2, 'time on the lower level kept running beside it');
  await healthy();
});

test('conditions: coins spent, the level before, VIP for SVIP, and Golden Glory', async () => {
  const u = await person(2_000_000), friend = await person();
  ok(await level('vip', 4, { requiredSpend: 50_000 }));
  ok(await level('vip', 5, { requiresPrevious: true }));
  ok(await level('svip', 1, { eligibility: { minVipLevel: 5 } }));
  ok(await level('svip', 2, { eligibility: { goldenGlory: true } }));
  assert.deepEqual((await offer(u, 'vip', 4)).missing, [{ need: 'coins_spent', coins: 50_000 }]);
  assert.equal(code(await buy(u, 'vip', 4)), 'not_eligible');
  const rose = ok(await by(u, 'GET', '/gifts')).gifts.find((g: any) => g.code === 'heart');
  const sent = ok(await by(u, 'POST', '/gifts/send', { giftId: rose.id, priceCoins: rose.priceCoins, receiverId: friend.userId, quantity: 1, requestId: rid() }));
  assert.equal((await offer(u, 'vip', 4)).state, 'open');
  ok(await as(finance, 'POST', `/gifts/transactions/${sent.id}/reverse`, { reason: 'automated test', requestId: rid() }));
  assert.equal((await offer(u, 'vip', 4)).state, 'locked', 'a reversed gift was not spent');
  assert.deepEqual((await offer(u, 'vip', 5)).missing, [{ need: 'previous_level', level: 4 }]);
  ok(await by(u, 'POST', '/gifts/send', { giftId: rose.id, priceCoins: rose.priceCoins, receiverId: friend.userId, quantity: 1, requestId: rid() }));
  ok(await buy(u, 'vip', 4));
  assert.deepEqual((await offer(u, 'svip', 1)).missing, [{ need: 'vip_level', level: 5 }]);
  ok(await buy(u, 'vip', 5));
  assert.deepEqual((await offer(u, 'svip', 2)).missing, [{ need: 'golden_glory' }]);
  ok(await buy(u, 'svip', 1));
  const show = ok(await by(friend, 'GET', `/users/${u.userId}/showcase`));
  assert.deepEqual([show.vip, show.svip], [5, 1], 'VIP and SVIP stand side by side');
  const poor = await person(99_999);
  assert.equal(code(await buy(poor, 'vip', 1)), 'insufficient_balance');
  assert.deepEqual([(await bag(poor)).length, await coins(poor)], [0, 99_999]);
  await healthy();
});

test('a level that cannot be renewed, and one closed while people still hold it', async () => {
  ok(await level('svip', 3, { renewable: false }));
  const u = await person(500_000);
  ok(await buy(u, 'svip', 3));
  assert.equal((await offer(u, 'svip', 3)).state, 'owned');
  assert.equal(code(await buy(u, 'svip', 3)), 'not_renewable');
  ok(await level('svip', 3, { enabled: false }));
  assert.equal((await buy(u, 'svip', 3)).status, 404);
  assert.equal(ok(await by(u, 'GET', '/memberships')).svip.mine.level, 3, 'a paid membership stays');
});

test('privileges work in rooms: gold name, first in the list, full rooms, more moderators, entrance', async () => {
  const entrance = await decor('entrances', 'Royal doors');
  ok(await level('vip', 6, { entranceId: entrance, privileges: { goldName: true, listFirst: true, enterFullRooms: true, extraModerators: 1 } }));
  const [owner, plain, star, late] = [await person(200_000), await person(), await person(200_000), await person()];
  const room = ok(await by(owner, 'POST', '/rooms', { title: 'Test', category: 'music', visibility: 'public', seatCount: 9, seatPermission: 'open' })).id;
  ok(await by(owner, 'POST', `/rooms/${room}/join`, {})); ok(await by(plain, 'POST', `/rooms/${room}/join`, {}));
  await t.owner.query(`UPDATE app_settings SET value = '2' WHERE key = 'room_max_people'`);
  assert.equal(code(await by(star, 'POST', `/rooms/${room}/join`, {})), 'room_full');
  ok(await buy(star, 'vip', 6));
  const heard: any[] = [], sub = t.app.get(Limiter).redis.duplicate();
  await sub.subscribe('mehfil:live');
  sub.on('message', (_, m) => heard.push(...JSON.parse(m)));
  ok(await by(star, 'POST', `/rooms/${room}/join`, {}));
  await new Promise((r) => setTimeout(r, 200));
  sub.disconnect();
  const joined = heard.find((e) => e.event?.type === 'joined').event;
  assert.deepEqual([joined.person.vip, joined.person.svip, joined.person.goldName, joined.entrance.name], [6, 0, true, 'Royal doors']);
  assert.equal(code(await by(late, 'POST', `/rooms/${room}/join`, {})), 'room_full');
  const people = ok(await by(owner, 'GET', `/rooms/${room}/people`));
  assert.deepEqual(people.map((p: any) => p.person.id), [owner.userId, star.userId, plain.userId], 'the member is listed before a guest who came earlier');
  await t.owner.query(`UPDATE app_settings SET value = '1' WHERE key = 'room_max_moderators'`);
  const promote = (x: U) => by(owner, 'POST', `/rooms/${room}/people/${x.userId}`, { action: 'make_moderator' });
  ok(await promote(plain));
  assert.equal(code(await promote(star)), 'too_many_moderators');
  ok(await buy(owner, 'vip', 6));
  ok(await promote(star));
});

/** Everything the server says to rooms while [what] runs. */
async function heardDuring(what: () => Promise<unknown>) {
  const heard: any[] = [], sub = t.app.get(Limiter).redis.duplicate();
  await sub.subscribe('mehfil:live');
  sub.on('message', (_, m) => heard.push(...JSON.parse(m)));
  await what();
  await new Promise((r) => setTimeout(r, 200));
  sub.disconnect();
  return heard;
}

test('SVIP in rooms: entry banner in every room, coming in unannounced, and protection from kicks', async () => {
  await t.owner.query(`UPDATE app_settings SET value = '500' WHERE key = 'room_max_people'`);
  await t.owner.query(`UPDATE app_settings SET value = '5' WHERE key = 'room_max_moderators'`);
  const bubble = await decor('bubbles', 'Royal bubble');
  ok(await level('svip', 8, { bubbleId: bubble, privileges: { invisibleEntry: true, kickProtection: true, globalEntryBanner: true } }));
  const [owner, mod, guest, star] = [await person(), await person(), await person(), await person(200_000)];
  const open = async (o: U, visibility = 'public') => ok(await by(o, 'POST', '/rooms', { title: 'Royal', category: 'music', visibility, seatCount: 9, seatPermission: 'open' })).id as string;
  const room = await open(owner), join = (u: U) => by(u, 'POST', `/rooms/${room}/join`, {}), act = (u: U, on: U, action: string) => by(u, 'POST', `/rooms/${room}/people/${on.userId}`, { action });
  for (const u of [owner, mod, guest]) ok(await join(u));
  ok(await act(owner, mod, 'make_moderator'));
  assert.equal((await by(star, 'PUT', '/memberships/hidden-entry', { on: true })).status, 403, 'only with the benefit');
  ok(await buy(star, 'svip', 8));

  let heard = await heardDuring(async () => ok(await join(star)));
  const banner = heard.find((e) => e.everywhere);
  assert.deepEqual([banner.event.type, banner.event.person.svip, banner.event.room.id], ['entry_banner', 8, room]);
  ok(await by(star, 'POST', `/rooms/${room}/leave`, {}));
  heard = await heardDuring(async () => ok(await join(star)));
  assert.ok(heard.some((e) => e.event?.type === 'joined') && !heard.some((e) => e.everywhere), 'the banner does not come again at once');

  assert.equal(code(await act(owner, star, 'kick')), 'kick_protected');
  assert.equal(code(await act(mod, star, 'kick')), 'kick_protected');
  assert.equal(code(await act(mod, star, 'ban')), 'kick_protected');
  ok(await by(star, 'POST', `/rooms/${room}/leave`, {}));

  ok(await by(star, 'PUT', '/memberships/hidden-entry', { on: true }));
  assert.equal(ok(await by(star, 'GET', '/memberships')).hiddenEntry, true);
  await t.app.get(Limiter).redis.del(`entry_banner:${star.userId}`);
  heard = await heardDuring(async () => ok(await join(star)));
  assert.ok(!heard.some((e) => e.event?.type === 'joined' || e.everywhere), 'nobody is told');
  const sees = async (u: U) => (ok(await by(u, 'GET', `/rooms/${room}/people`)) as any[]).some((p) => p.person.id === star.userId);
  assert.deepEqual([await sees(guest), await sees(mod), await sees(owner), await sees(star)], [false, true, true, true], 'those who keep order still see everybody');
  ok(await by(star, 'POST', `/rooms/${room}/seats`, { action: 'take', position: 3 }));
  assert.equal(await sees(guest), true, 'on a microphone nobody is hidden');
  ok(await act(owner, star, 'ban'));
  assert.equal((await join(star)).status, 403, 'the owner has the last word');
  ok(await by(star, 'PUT', '/memberships/hidden-entry', { on: false }));
});

test('an administrator gives a level and ends it again: no coins move, everything is logged', async () => {
  const u = await person(300_000), who = ok(await by(u, 'GET', '/me')).publicId as number;
  const give = (a: A, body: object = {}) => as(a, 'POST', '/memberships/grants', { publicId: who, track: 'svip', level: 9, days: 30, reason: 'automated test', requestId: rid(), ...body });
  for (const a of [content, finance, userAdmin]) assert.equal((await give(a)).status, 403);
  for (const bad of [{ days: 0 }, { level: 11 }, { reason: '' }, { coins: 5 }]) assert.equal((await give(vipAdmin, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await give(vipAdmin, { publicId: 1 })).status, 404);
  const requestId = rid(), one = ok(await give(vipAdmin, { requestId })), again = ok(await give(vipAdmin, { requestId }));
  assert.equal(one.membershipId, again.membershipId);
  assert.deepEqual([ok(await by(u, 'GET', '/me')).svipLevel, await coins(u), (await bag(u)).filter((i) => i.equipped).map((i) => i.kind).sort()], [9, 300_000, ['badges', 'bubbles', 'entrances', 'frames']]);
  const row = ok(await as(vipAdmin, 'GET', '/memberships/members?track=svip&level=9')).rows.find((m: any) => m.userId === u.userId);
  assert.deepEqual([row.coins ?? null, row.givenBecause, typeof row.givenBy], [null, 'automated test', 'string']);
  await healthy();
  ok(await buy(u, 'vip', 6));
  const paid = ok(await as(vipAdmin, 'GET', '/memberships/members?track=vip&level=6')).rows.find((m: any) => m.userId === u.userId);
  const end = (id: string) => as(vipAdmin, 'POST', `/memberships/grants/${id}/end`, { reason: 'automated test' });
  assert.equal(code(await end(paid.id)), 'paid_membership');
  ok(await end(one.membershipId));
  assert.equal(code(await end(one.membershipId)), 'already_ended');
  assert.deepEqual([ok(await by(u, 'GET', '/me')).svipLevel, ok(await by(u, 'GET', '/me')).vipLevel], [0, 6]);
  assert.ok((await bag(u)).filter((i) => i.source === 'svip').every((i) => i.expired && !i.equipped));
  assert.deepEqual((await t.db.query(`SELECT action FROM audit_logs WHERE target_id = $1 AND action LIKE 'membership.%' ORDER BY id`, [u.userId])).map((r: any) => r.action), ['membership.given', 'membership.ended']);
  await healthy();
});

test('reminders come once, before and at the end, and not when a longer level goes on', async () => {
  ok(await level('vip', 7, { durationDays: 20 })); ok(await level('vip', 8, { durationDays: 90 }));
  const [one, two] = [await person(500_000), await person(500_000)], jobs = t.app.get(MembershipJobs);
  ok(await buy(one, 'vip', 7)); ok(await buy(two, 'vip', 7)); ok(await buy(two, 'vip', 8));
  const notes = async (u: U) => ok(await by(u, 'GET', '/me/notifications')).items.filter((n: any) => n.kind === 'membership').map((n: any) => n.title);
  await jobs.run();
  assert.deepEqual(await notes(one), []);
  await later(one, 18); await later(two, 18);
  await Promise.all([jobs.run(), jobs.run()]);
  assert.deepEqual([await notes(one), await notes(two)], [['VIP 7 ends soon'], []]);
  await later(one, 3); await later(two, 3);
  await jobs.run(); await jobs.run();
  assert.deepEqual([await notes(one), await notes(two)], [['VIP 7 has ended', 'VIP 7 ends soon'], []]);
});

test('the database itself refuses invented memberships and items', async () => {
  const u = await person(300_000);
  ok(await buy(u, 'vip', 1));
  const refuse = (sql: string, args: unknown[] = []) => assert.rejects(t.db.query(sql, args), /record of a purchase|no membership behind|violates check/);
  await refuse(`UPDATE memberships SET ends_at = ends_at + interval '1 year' WHERE user_id = $1`, [u.userId]);
  await refuse('DELETE FROM memberships WHERE user_id = $1', [u.userId]);
  await refuse(`INSERT INTO inventory (user_id, frame_id, source, source_reference, expires_at) SELECT $1, id, 'vip', 'x', now() + interval '1 day' FROM frames LIMIT 1`, [u.userId]);
  await refuse(`UPDATE vip_levels SET enabled = true, price_coins = NULL WHERE level = 10`);
});

test('the bag in the panel: search, sources, payments, and the check finds what does not add up', async () => {
  const u = await person(300_000);
  const frame = ok(await as(content, 'POST', '/decor/frames', { name: 'Shop Frame', assetUrl: '', priceCoins: 5000, durationDays: 7, eligibility: 'all', minLevel: 0, active: true })).id;
  ok(await buy(u, 'vip', 1));
  ok(await by(u, 'POST', `/store/frames/${frame}/buy`, { priceCoins: 5000, requestId: rid() }));
  const one = ok(await as(userAdmin, 'GET', `/inventory/users/${u.userId}`));
  assert.deepEqual([one.items.length, one.memberships.length, one.payments.map((p: any) => [p.name, p.coins])], [4, 1, [['Shop Frame', 5000], ['VIP 1', 100_000]]]);
  const found = ok(await as(userAdmin, 'GET', '/inventory?q=Shop&kind=frame&state=active&source=purchase'));
  assert.deepEqual([found.total, found.rows[0].userId, found.rows[0].reference], [1, u.userId, one.payments[0].id]);
  assert.equal(ok(await as(userAdmin, 'GET', '/inventory?state=expired&q=Shop')).total, 0);
  const members = ok(await as(vipAdmin, 'GET', '/memberships/members?track=vip&level=1'));
  assert.ok(members.rows.some((m: any) => m.userId === u.userId && m.coins === 100_000 && m.state === 'active'));
  assert.ok(ok(await as(vipAdmin, 'GET', '/memberships/levels')).vip[0].coinsPaid > 0);
  await healthy();
  await t.owner.query(`INSERT INTO inventory (user_id, frame_id, source, source_reference) VALUES ($1, $2, 'purchase', 'invented')`, [u.userId, frame]);
  await t.owner.query(`INSERT INTO memberships (user_id, vip_level, ends_at) VALUES ($1, 2, now() + interval '1 day')`, [u.userId]);
  assert.deepEqual(ok(await as(userAdmin, 'GET', '/inventory/check')).problems.map((p: any) => p.problem).sort(), ['a membership has no matching payment', 'an item marked as bought has no payment']);
});

test('our own artwork is on every level and in the store, and is added only once', async () => {
  const fresh = await setup();
  try {
    const q = async (sql: string) => (await fresh.owner.query(sql)).rows;
    for (const track of ['vip', 'svip']) {
      const [n] = await q(`SELECT count(DISTINCT f.asset_url)::int AS f, count(DISTINCT b.asset_url)::int AS b, count(DISTINCT e.asset_url)::int AS e, count(DISTINCT d.asset_url)::int AS d FROM ${track}_levels l
        JOIN frames f ON f.id = l.frame_id AND f.min_level = l.level AND f.eligibility = '${track}' AND f.price_coins IS NULL JOIN badges b ON b.id = l.badge_id AND b.name = l.name || ' Badge'
        JOIN entrance_effects e ON e.id = l.entrance_effect_id AND e.min_level = l.level JOIN decorations d ON d.id = l.bubble_id AND d.kind = 'bubble' AND d.min_level = l.level`);
      assert.deepEqual(n, { f: 10, b: 10, e: 10, d: 10 });
    }
    assert.ok((await q(`SELECT min(animation_ms) > (SELECT max(e.animation_ms) FROM vip_levels l JOIN entrance_effects e ON e.id = l.entrance_effect_id) AS longer FROM svip_levels l JOIN entrance_effects e ON e.id = l.entrance_effect_id`))[0].longer);
    const shop = await q(`SELECT kind, count(DISTINCT asset_url)::int AS n FROM (SELECT 'frame' AS kind, asset_url, more_offers FROM frames WHERE price_coins > 0 UNION ALL SELECT 'entrance', asset_url, more_offers FROM entrance_effects WHERE price_coins > 0
      UNION ALL SELECT kind, asset_url, more_offers FROM decorations WHERE price_coins > 0) x WHERE jsonb_array_length(more_offers) = 2 GROUP BY 1 ORDER BY 1`);
    assert.deepEqual(shop, ['background', 'banner', 'bubble', 'entrance', 'frame', 'mic_wave', 'name_tag'].map((kind) => ({ kind, n: 10 })));
    const url = (await q(`SELECT f.asset_url FROM frames f JOIN svip_levels l ON l.frame_id = f.id WHERE l.level = 10`))[0].asset_url;
    const r = await fresh.app.inject({ method: 'GET', url });
    assert.deepEqual([r.statusCode, r.headers['content-type'], r.rawPayload.toString('latin1', 8, 12)], [200, 'image/webp', 'WEBP']);
    // The owner takes one off and renames another: starting the server again changes nothing back.
    await q(`UPDATE vip_levels SET frame_id = NULL WHERE level = 1`);
    await q(`UPDATE frames SET name = 'Mine' WHERE name = 'Steel Knight Frame'`);
    const before = await q('SELECT count(*)::int AS n FROM frames');
    await migrate(fresh.ownerUrl);
    assert.deepEqual(await q('SELECT count(*)::int AS n FROM frames'), before);
    assert.equal((await q('SELECT frame_id FROM vip_levels WHERE level = 1'))[0].frame_id, null);
  } finally { await fresh.close(); }
});
