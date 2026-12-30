import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { Events } from '../src/events/events.js';
import { RankingBadges } from '../src/events/ranking-badges.js';
import { post } from '../src/ledger/ledger.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, game: Awaited<ReturnType<typeof newAdmin>>, content: typeof game, agencies: typeof game;
before(async () => { t = await setup(); [game, content, agencies] = [await newAdmin(t, ['game_admin']), await newAdmin(t, ['content_admin']), await newAdmin(t, ['agency_admin'])]; });
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>>;
const person = async (name: string, coins = 10_000_000): Promise<U> => {
  await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1');
  const u = await newUser(t);
  await t.db.query('UPDATE profiles SET display_name = $2 WHERE user_id = $1', [u.userId, name]);
  if (coins) await t.db.tx((tx) => post(tx, { type: 'promotion', reference: `test:${randomUUID()}`, reason: 'test coins', entries: [{ user: u.userId, account: 'purchased_coins', amount: coins }, { account: 'sys_coins_issued', amount: -coins }] }));
  return u;
};
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const as = (a: typeof game, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });
const done = async (method: string, path: string, body?: object) => { const r = await as(game, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const refused = async (code: string, method: string, path: string, body?: object) => { const r = await as(game, method, path, body); assert.equal(r.body?.error?.code, code, `${r.status} ${JSON.stringify(r.body)}`); };
let shelf: any[] = [];
const give = async (from: U, to: U, quantity = 1, code = 'heart') => {
  if (!shelf.length) shelf = (await ok(from, 'GET', '/gifts')).gifts;
  const g = shelf.find((x) => x.code === code);
  return (await ok(from, 'POST', '/gifts/send', { giftId: g.id, priceCoins: g.priceCoins, receiverId: to.userId, quantity, requestId: randomUUID() })).id as string;
};
const HEART = 50_000;
/** Changes history past the rules of the database, standing in for time. */
const rewrite = async (...changes: [string, unknown[]][]) => {
  await t.owner.query('BEGIN'); await t.owner.query('SET LOCAL session_replication_role = replica');
  for (const [sql, args] of changes) await t.owner.query(sql, args);
  await t.owner.query('COMMIT');
};
/** The event began an hour ago; every gift so far was sent before that. */
const started = (id: string) => rewrite([`UPDATE events SET starts_at = date_trunc('minute', now()) - interval '1 hour' WHERE id = $1`, [id]], [`UPDATE gift_transactions SET created_at = created_at - interval '2 hours'`, []]);
const ended = (id: string) => rewrite([`UPDATE events SET ends_at = now() - interval '2 minutes', starts_at = least(starts_at, now() - interval '1 hour') WHERE id = $1`, [id]], [`UPDATE gift_transactions SET created_at = created_at - interval '3 minutes'`, []]);
const settle = () => t.app.get(Events).settleDue();
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const draft = (o: object = {}) => ({ title: 'Rose Week', titleUr: 'گلاب ہفتہ', description: 'Send gifts', descriptionUr: '', kind: 'gift', board: 'givers', startsAt: at(1), endsAt: at(600), repeats: false, rules: {}, rewards: [], bannerId: null, ...o });
const make = async (o: object = {}) => { const { id } = await done('POST', '/events', draft(o)); await done('POST', `/events/${id}/publish`, {}); return id as string; };
const item = async (table: string, name: string, eligibility = 'event') => (await t.db.one(`INSERT INTO ${table} (name, eligibility) VALUES ($1, $2) RETURNING id`, [name, eligibility]))!.id as string;
const lines = (r: any, among: string[]) => r.items.filter((x: any) => among.includes(x.id)).map((x: any) => [x.id, x.score / HEART]);

test('rankings: givers, receivers, hosts, rooms, families and agencies count the same gifts', async () => {
  const [ali, sana, host, other] = [await person('Ali'), await person('Sana'), await person('Host'), await person('Other')];
  const room = (await t.db.one(`INSERT INTO rooms (title, owner_id) VALUES ('Mehfil', $1) RETURNING id`, [host.userId]))!.id as string;
  const secret = (await t.db.one(`INSERT INTO rooms (title, owner_id, visibility) VALUES ('Secret', $1, 'invite') RETURNING id`, [other.userId]))!.id as string;
  await give(ali, host); // before the approval: a gift to a person, not yet to a host
  await t.db.query(`INSERT INTO hosts (user_id, status, approved_at) VALUES ($1, 'approved', now())`, [host.userId]);
  const agency = async (name: string, owner: U) => (await t.db.one(`INSERT INTO agencies (name, code, owner_id, status, approved_at) VALUES ($1, $2, $3, 'approved', now()) RETURNING id`, [name, name.toUpperCase(), owner.userId]))!.id as string;
  const [lions, stars] = [await agency('Lions', sana), await agency('Stars', other)];
  await t.db.query(`INSERT INTO agency_members (user_id, agency_id, role) VALUES ($1, $2, 'owner'), ($3, $4, 'host')`, [sana.userId, lions, host.userId, lions]);
  const family = (await ok(ali, 'POST', '/families', { name: 'Ranked', tag: 'RNK', joinMode: 'open' })).id as string;
  await give(ali, host, 2); await give(sana, host, 5);
  await t.db.query(`UPDATE agency_members SET agency_id = $2 WHERE user_id = $1`, [host.userId, stars]);
  await give(sana, host, 1);
  await rewrite([`UPDATE gift_transactions SET room_id = $1 WHERE sender_id = $2`, [room, ali.userId]], [`UPDATE gift_transactions SET room_id = $1 WHERE sender_id = $2`, [secret, sana.userId]]);
  const all = [ali, sana, host, other].map((u) => u.userId), board = async (u: U, b: string) => ok(u, 'GET', `/rankings/${b}`);
  assert.deepEqual(lines(await board(ali, 'givers'), all), [[sana.userId, 6], [ali.userId, 3]]);
  assert.deepEqual(lines(await board(ali, 'receivers'), all), [[host.userId, 9]]);
  assert.deepEqual(lines(await board(ali, 'hosts'), all), [[host.userId, 8]]);
  assert.deepEqual(lines(await board(ali, 'rooms'), [room, secret]), [[room, 3]], 'an invite-only room is not shown');
  assert.deepEqual(lines(await board(ali, 'families'), [family]), [[family, 2]]);
  assert.deepEqual((await ok(ali, 'GET', '/families/ranking')).families.map((f: any) => [f.id, f.coins]), (await board(ali, 'families')).items.map((f: any) => [f.id, f.score]), 'one truth about families');
  const both = await board(sana, 'agencies');
  assert.deepEqual(lines(both, [lions, stars]), [[lions, 7], [stars, 1]], 'a gift stays with the agency the host was in');
  assert.deepEqual([both.items[0].name, both.items[0].code, both.items[1].members, both.mine], ['Lions', 'LIONS', 1, { id: lions, place: 1, score: 7 * HEART }]);
  // The administrators' list of agencies has the same order.
  const panel = (await as(agencies, 'GET', '/agencies')).body.agencies;
  assert.deepEqual(panel.filter((a: any) => a.rank).map((a: any) => [a.id, a.rank]), both.items.map((a: any) => [a.id, a.place]));
  assert.equal((await board(ali, 'agencies')).mine, null); assert.equal((await board(ali, 'hosts')).mine, null);
  assert.deepEqual((await board(host, 'givers')).mine, { id: host.userId, place: null, score: 0 });
  assert.doesNotMatch(JSON.stringify(both) + JSON.stringify(await board(ali, 'hosts')), /earning|phone|\+92|commission/i);
  // Blocked people and suspended agencies drop out.
  await t.db.query(`UPDATE users SET status = 'banned' WHERE id = $1`, [sana.userId]);
  await t.db.query(`UPDATE agencies SET status = 'suspended' WHERE id = $1`, [lions]);
  assert.deepEqual(lines(await board(ali, 'givers'), all), [[ali.userId, 3]]);
  assert.deepEqual(lines(await board(ali, 'agencies'), [lions, stars]), [[stars, 1]]);
  assert.deepEqual((await as(game, 'GET', '/rankings/givers')).body.items, (await board(ali, 'givers')).items);
  assert.equal((await as(content, 'GET', '/rankings/givers')).status, 403);
  assert.equal((await call(ali, 'GET', '/rankings/everything')).status, 400);
  assert.deepEqual((await ok(ali, 'GET', '/rankings/givers?period=last_week')).items, []);
});

test('an event: drafted, published, counted live, settled once with rewards and messages', async () => {
  const [ali, sana, zara, far] = [await person('Ali'), await person('Sana'), await person('Zara'), await person('Far')];
  await t.db.query(`UPDATE profiles SET language = 'ur' WHERE user_id = $1`, [sana.userId]);
  const [frame, badge, shop] = [await item('frames', 'Winner Frame'), await item('badges', 'Top Three'), await item('frames', 'Shop Frame', 'all')];
  await refused('not_an_event_item', 'POST', '/events', draft({ rewards: [{ from: 1, to: 1, kind: 'frames', itemId: shop, days: 7 }] }));
  const glory = (await t.db.one('SELECT frame_id FROM golden_glory_rewards'))!.frame_id;
  await refused('not_an_event_item', 'POST', '/events', draft({ rewards: [{ from: 1, to: 1, kind: 'frames', itemId: glory, days: null }] }));
  for (const broken of [{ endsAt: at(-5) }, { board: null, rewards: [{ from: 1, to: 1, kind: 'frames', itemId: frame, days: 7 }] }, { rewards: [{ from: 3, to: 1, kind: 'frames', itemId: frame, days: 7 }] }, { board: 'rooms', rules: { minAccountDays: 3 } }, { rewards: [{ from: 1, to: 1, coins: 500 }] }]) {
    await refused('invalid_input', 'POST', '/events', draft(broken));
  }
  await refused('not_found', 'POST', '/events', draft({ rules: { categories: ['nothing'] } }));
  const rewards = [{ from: 1, to: 1, kind: 'frames', itemId: frame, days: 7 }, { from: 1, to: 3, kind: 'badges', itemId: badge, days: null }];
  const body = draft({ rules: { categories: ['love'], minScore: 2 * HEART }, rewards }), { id } = await done('POST', '/events', body);
  assert.equal((await call(ali, 'GET', `/events/${id}`)).status, 404, 'a draft is not public');
  await done('POST', `/events/${id}/publish`, {});
  await refused('already_published', 'POST', `/events/${id}/publish`, {});
  assert.deepEqual((await ok(ali, 'GET', '/events')).upcoming.map((e: any) => e.id), [id]);
  await give(ali, far, 9); // too early
  await started(id);
  await give(ali, far, 3); await give(sana, far, 3); await give(sana, far, 5, 'rose'); await give(zara, far, 1);
  const now = await ok(zara, 'GET', `/events/${id}`);
  assert.deepEqual([now.state, now.categories.map((c: any) => c.key), now.rewards[0].name], ['running', ['love'], 'Winner Frame']);
  assert.deepEqual(now.items.map((x: any) => [x.place, x.name, x.score / HEART]), [[1, 'Ali', 3], [2, 'Sana', 3], [3, 'Zara', 1]], 'who reached an equal score first is ahead');
  assert.deepEqual(now.mine, { id: zara.userId, place: 3, score: HEART });
  // Started: only the texts, the banner and the repetition may change.
  const e = (await done('GET', `/events/${id}`));
  const same = { ...body, startsAt: e.startsAt, endsAt: e.endsAt };
  await done('PUT', `/events/${id}`, { ...same, title: 'Dil Week' });
  await refused('event_started', 'PUT', `/events/${id}`, { ...same, endsAt: at(900) });
  await refused('event_started', 'PUT', `/events/${id}`, { ...same, rewards: [] });
  await settle();
  assert.equal((await done('GET', `/events/${id}`)).state, 'running', 'not before its end');
  await ended(id);
  assert.equal((await ok(ali, 'GET', `/events/${id}`)).state, 'finishing');
  await Promise.all([settle(), settle(), settle()]);
  const last = await ok(zara, 'GET', `/events/${id}`);
  assert.deepEqual([last.state, last.items.map((x: any) => x.name), last.mine.place], ['ended', ['Ali', 'Sana', 'Zara'], 3]);
  const bag = async (u: U) => (await ok(u, 'GET', '/me/bag')).map((i: any) => [i.name, i.source, i.expiresAt === null]).sort();
  assert.deepEqual([await bag(ali), await bag(sana), await bag(zara)], [[['Top Three', 'event', true], ['Winner Frame', 'event', false]], [['Top Three', 'event', true]], []], 'too few coins for a reward');
  const mail = async (u: U) => (await ok(u, 'GET', '/me/notifications')).items.filter((n: any) => n.kind === 'event');
  assert.equal((await mail(ali)).length, 1); assert.match((await mail(ali))[0].body, /number 1.*Winner Frame, Top Three/); assert.equal((await mail(ali))[0].data.eventId, id);
  assert.match((await mail(sana))[0].body, /نمبر 2/); assert.equal((await mail(sana))[0].title, 'گلاب ہفتہ');
  // Results are fixed: later changes to the gifts do not move them, and nothing can be edited.
  await rewrite([`UPDATE gift_transactions SET status = 'reversed' WHERE sender_id = $1`, [ali.userId]]);
  assert.equal((await ok(ali, 'GET', `/events/${id}`)).items[0].name, 'Ali');
  await refused('event_over', 'PUT', `/events/${id}`, same); await refused('event_over', 'POST', `/events/${id}/cancel`, { reason: 'Too late now' });
  await assert.rejects(t.db.query('UPDATE event_scores SET place = 9 WHERE event_id = $1', [id]));
  // A reward can be taken back once, with a reason.
  const award = (await done('GET', `/events/${id}`)).awards.find((w: any) => w.item === 'Winner Frame');
  await done('POST', `/events/${id}/awards/${award.id}/revoke`, { reason: 'Gifts were reversed' });
  await refused('already_revoked', 'POST', `/events/${id}/awards/${award.id}/revoke`, { reason: 'Gifts were reversed' });
  assert.deepEqual(await bag(ali), [['Top Three', 'event', true]]);
  assert.deepEqual((await t.db.query(`SELECT action FROM audit_logs WHERE admin_id = $1 AND (target_id = $2 OR detail->>'eventId' = $2) ORDER BY id`, [game.id, id])).map((r) => r.action), ['event.created', 'event.published', 'event.updated', 'event.reward_revoked']);
});

test('the owner of a room, family or agency receives its reward, and time adds up', async () => {
  const [ali, far] = [await person('Ali'), await person('Far')], frame = await item('frames', 'Family Frame');
  const family = (await ok(ali, 'POST', '/families', { name: 'Winners', tag: 'WIN', joinMode: 'open' })).id as string;
  for (let i = 0; i < 2; i++) {
    const id = await make({ kind: 'family', board: 'families', rewards: [{ from: 1, to: 1, kind: 'frames', itemId: frame, days: 10 }] });
    await started(id); await give(ali, far); await ended(id);
    await rewrite([`UPDATE family_log SET at = at - interval '1 day' WHERE family_id = $1`, [family]]);
    await settle();
    const v = await ok(ali, 'GET', `/events/${id}`);
    assert.deepEqual([v.items[0].name, v.mine.place], ['Winners', 1]);
  }
  const days = (await ok(ali, 'GET', '/me/bag')).map((x: any) => Math.round((Date.parse(x.expiresAt) - Date.now()) / 86_400_000)).sort((a: number, b: number) => a - b);
  assert.deepEqual(days, [10, 20]);
});

test('repeating events, new accounts, announcements and cancelling', async () => {
  const [ali, far] = [await person('Ali'), await person('Far')];
  const month = { kind: 'monthly', repeats: true, startsAt: '2099-01-01T00:00:00+05:00' };
  for (const o of [{ kind: 'gift', repeats: true }, { kind: 'daily', repeats: true, endsAt: at(60 * 25) }, { ...month, endsAt: '2099-01-31T00:00:00+05:00' }, { ...month, startsAt: '2099-01-30T00:00:00+05:00', endsAt: '2099-01-31T00:00:00+05:00' }]) await refused('invalid_input', 'POST', '/events', draft(o));
  const next = async (id: string) => (await t.db.one('SELECT id, starts_at, ends_at, status, repeats FROM events WHERE previous_id = $1', [id]))!;
  // A full month stays a full month: February follows January.
  const jan = await make({ ...month, endsAt: '2099-02-01T00:00:00+05:00' });
  await rewrite([`UPDATE events SET starts_at = '2026-01-01T00:00+05', ends_at = '2026-02-01T00:00+05' WHERE id = $1`, [jan]]);
  await settle();
  const feb = await next(jan);
  assert.deepEqual([feb.starts_at.toISOString(), feb.ends_at.toISOString(), feb.status], ['2026-01-31T19:00:00.000Z', '2026-02-28T19:00:00.000Z', 'published']);
  await done('POST', `/events/${feb.id}/cancel`, { reason: 'Only a test of months' });
  await settle();
  assert.equal(await next(feb.id), undefined, 'a cancelled event does not repeat');
  const day = await make({ kind: 'daily', repeats: true, endsAt: at(120), rules: { minAccountDays: 5 } });
  await started(day); await give(ali, far);
  assert.deepEqual((await ok(ali, 'GET', `/events/${day}`)).items, [], 'the account is too new');
  await rewrite([`UPDATE users SET created_at = now() - interval '9 days' WHERE id = $1`, [ali.userId]]);
  assert.equal((await ok(ali, 'GET', `/events/${day}`)).items.length, 1);
  await ended(day); await settle();
  const old = (await t.db.one('SELECT starts_at, ends_at FROM events WHERE id = $1', [day]))!, tomorrow = await next(day);
  assert.deepEqual([+tomorrow.starts_at - +old.starts_at, +tomorrow.ends_at - +old.ends_at, tomorrow.repeats], [86_400_000, 86_400_000, true]);
  await done('POST', `/events/${tomorrow.id}/cancel`, { reason: 'Enough days' });
  assert.equal((await call(ali, 'GET', `/events/${tomorrow.id}`)).status, 404);
  // The daily lucky event is there from the start.
  const lucky = (await ok(ali, 'GET', '/events')).running.find((e: any) => e.board === 'lucky');
  assert.deepEqual([lucky.title, lucky.kind], ['Lucky Champion of the day', 'daily']);
  const news = await make({ kind: 'promotion', board: null });
  await started(news);
  assert.deepEqual([(await ok(ali, 'GET', `/events/${news}`)).items, (await ok(ali, 'GET', '/events')).running.map((e: any) => e.id).filter((id: string) => id !== lucky.id)], [[], [news]]);
  await ended(news); await settle();
  assert.equal((await ok(ali, 'GET', `/events/${news}`)).state, 'ended');
  const past = await done('POST', '/events', draft({ startsAt: at(-60) }));
  await refused('start_passed', 'POST', `/events/${past.id}/publish`, {});
  assert.deepEqual((await done('GET', '/events?state=draft')).events.map((e: any) => e.id), [past.id]);
  assert.ok((await done('GET', '/events/options')).items.some((i: any) => i.name === 'Winner Frame'));
  for (const path of ['/events', '/events/options', `/events/${past.id}`]) assert.equal((await as(content, 'GET', path)).status, 403);
  assert.equal((await as(content, 'POST', '/events', draft())).status, 403);
});

test('ranking badges: the first three of a finished day, week and month, once, and never coins', async () => {
  const badges = t.app.get(RankingBadges), [ali, sana, zara, dua, far] = [await person('Ali'), await person('Sana'), await person('Zara'), await person('Dua'), await person('Far')];
  await rewrite([`UPDATE gift_transactions SET created_at = created_at - interval '90 days'`, []]);
  // Everything about the clock is relative to today, so this test gives gifts "yesterday".
  await give(ali, far, 4); await give(sana, far, 3); await give(zara, far, 2); await give(dua, far, 1);
  const moved = `(date_trunc('day', now() AT TIME ZONE 'Asia/Karachi') - interval '12 hours') AT TIME ZONE 'Asia/Karachi'`;
  await rewrite([`UPDATE gift_transactions SET created_at = ${moved} WHERE receiver_id = $1`, [far.userId]]);
  const coins = async () => (await t.db.one(`SELECT sum(balance) AS n FROM accounts WHERE user_id = ANY($1)`, [[ali, sana, zara, dua, far].map((u) => u.userId)]))!.n;
  const before = await coins(), bag = async (u: U) => (await ok(u, 'GET', '/me/bag')).filter((i: any) => i.kind === 'badges');
  await badges.awardDue();
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM ranking_results'))!.n, 0, 'nothing for a time before the feature');
  await t.db.query(`UPDATE app_settings SET value = to_jsonb(now() - interval '100 days') WHERE key = 'ranking_badges_since'`);
  await Promise.all([badges.awardDue(), badges.awardDue(), badges.awardDue()]);
  const day = async (b: string) => (await done('GET', `/rankings/${b}/badges`)).awards.filter((w: any) => w.period === 'day').map((w: any) => [w.place, w.displayName, w.badge]);
  assert.deepEqual(await day('givers'), [[1, 'Ali', 'Gold Top Rich'], [2, 'Sana', 'Silver Top Rich'], [3, 'Zara', 'Bronze Top Rich']]);
  assert.deepEqual(await day('receivers'), [[1, 'Far', 'Gold Top Charm']]);
  assert.deepEqual(await day('agencies'), []);
  const mine = await bag(ali);
  assert.ok(mine.length >= 1 && mine.every((i: any) => i.equipped && i.name === 'Gold Top Rich' && i.assetUrl.startsWith('/v1/media/')), JSON.stringify(mine));
  assert.deepEqual(await bag(dua), [], 'fourth');
  assert.equal(await coins(), before, 'a ranking never moves a coin');
  const mail = (await ok(sana, 'GET', '/me/notifications')).items.find((n: any) => n.data.ranking === 'givers' && n.data.period === 'yesterday');
  assert.match(mail.body, /Number 2 of the daily ranking.*Silver Top Rich for a day/);
  const shown = await ok(ali, 'GET', '/rankings/givers?period=yesterday');
  assert.deepEqual([shown.items.slice(0, 4).map((x: any) => x.name), shown.badges.days, shown.badges.items.map((x: any) => x.name)], [['Ali', 'Sana', 'Zara', 'Dua'], 1, ['Gold Top Rich', 'Silver Top Rich', 'Bronze Top Rich']]);
  assert.equal((await ok(ali, 'GET', '/rankings/lucky?period=today')).badges, null, 'the daily lucky event has its own badge');
  assert.equal((await ok(ali, 'GET', '/rankings/lucky?period=last_month')).badges.days, 30);
  // Taking one back, and switching all of them off.
  const award = (await done('GET', '/rankings/givers/badges')).awards.find((w: any) => w.period === 'day' && w.place === 1), had = mine.length;
  await done('POST', `/rankings/awards/${award.id}/revoke`, { reason: 'Gifts were reversed' });
  await refused('already_revoked', 'POST', `/rankings/awards/${award.id}/revoke`, { reason: 'Gifts were reversed' });
  assert.equal((await bag(ali)).length, had - 1);
  await done('PUT', '/rankings/badges', { on: false, reason: 'Taking a break' });
  assert.equal((await ok(ali, 'GET', '/rankings/givers')).badges, null);
  assert.equal((await done('GET', '/rankings/givers/badges')).on, false);
  await done('PUT', '/rankings/badges', { on: true, reason: 'Back again' });
  const results = async () => (await t.db.one('SELECT count(*)::int AS n FROM ranking_results'))!.n, n = await results();
  await badges.awardDue();
  assert.equal(await results(), n, 'what ended while it was off gives nothing later');
  assert.equal((await as(content, 'PUT', '/rankings/badges', { on: false, reason: 'Not allowed' })).status, 403);
  assert.equal((await done('GET', '/events/options')).usual.length, 3);
});
