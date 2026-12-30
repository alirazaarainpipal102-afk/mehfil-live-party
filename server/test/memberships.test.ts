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
const BASE = { enabled: true, priceCoins: 100_000, durationDays: 30, renewable: true, renewalPriceCoins: null, renewalGraceDays: 0, requiredSpend: 0, requiresPrevious: false, frameId: null, badgeId: null, entranceId: null, privileges: {}, reason: 'automated test' };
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

test('nothing is on sale until the owner opens a level with a price', async () => {
  const u = await person(1_000_000);
  const { coinsSpent, vip, svip } = ok(await by(u, 'GET', '/memberships'));
  assert.deepEqual([coinsSpent, vip.mine, vip.levels, svip.mine, svip.levels], [0, null, [], null, []]);
  assert.equal(new Set([...vip.emblems, ...svip.emblems].filter((e: string) => /^\/v1\/media\/[0-9a-f-]{36}$/.test(e))).size, 20, 'every level shows its own emblem');
  assert.equal((await buy(u, 'vip', 1)).status, 404);
  const all = ok(await as(vipAdmin, 'GET', '/memberships/levels'));
  assert.deepEqual([all.vip.length, all.svip.length], [10, 10]);
  assert.ok([...all.vip, ...all.svip].every((l: any) => !l.enabled && l.priceCoins === null));
  assert.equal(code(await level('vip', 1, { priceCoins: null })), 'price_needed');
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
  assert.deepEqual([log.reason, log.detail.before.price_coins, log.detail.after.priceCoins], ['automated test', null, 777]);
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
  const room = ok(await by(owner, 'POST', '/rooms', { title: 'Test', category: 'music', visibility: 'public', seatCount: 8, seatPermission: 'open' })).id;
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

test('our own artwork is on every level, for no price, and is added only once', async () => {
  const fresh = await setup();
  try {
    const q = async (sql: string) => (await fresh.owner.query(sql)).rows;
    for (const [t, entrances] of [['vip', 0], ['svip', 10]] as const) {
      const [n] = await q(`SELECT count(f.id)::int AS f, count(b.id)::int AS b, count(e.id)::int AS e, bool_or(l.enabled OR l.price_coins IS NOT NULL) AS sale FROM ${t}_levels l
        JOIN frames f ON f.id = l.frame_id AND f.name = l.name || ' Frame' AND f.min_level = l.level AND f.eligibility = '${t}' AND f.price_coins IS NULL AND f.animated
        JOIN badges b ON b.id = l.badge_id AND b.name = l.name || ' Badge' LEFT JOIN entrance_effects e ON e.id = l.entrance_effect_id AND e.animated AND e.min_level = l.level`);
      assert.deepEqual(n, { f: 10, b: 10, e: entrances, sale: false });
    }
    const url = (await q(`SELECT asset_url FROM frames WHERE name = 'SVIP 10 Frame'`))[0].asset_url;
    const r = await fresh.app.inject({ method: 'GET', url });
    assert.deepEqual([r.statusCode, r.headers['content-type'], r.rawPayload.toString('latin1', 8, 12)], [200, 'image/webp', 'WEBP']);
    // The owner takes one off and renames another: starting the server again changes nothing back.
    await q(`UPDATE vip_levels SET frame_id = NULL WHERE level = 1`);
    await q(`UPDATE frames SET name = 'Mine' WHERE name = 'VIP 2 Frame'`);
    const before = await q('SELECT count(*)::int AS n FROM frames');
    await migrate(fresh.ownerUrl);
    assert.deepEqual(await q('SELECT count(*)::int AS n FROM frames'), before);
    assert.equal((await q('SELECT frame_id FROM vip_levels WHERE level = 1'))[0].frame_id, null);
  } finally { await fresh.close(); }
});
