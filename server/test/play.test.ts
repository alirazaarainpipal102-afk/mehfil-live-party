import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { ROUND_GAMES } from '../src/games/chance.js';
import { Games } from '../src/games/games.js';
import { Play, SHOW_MS } from '../src/games/play.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, admin: Awaited<ReturnType<typeof newAdmin>>, content: typeof admin;
before(async () => { t = await setup(); [admin, content] = [await newAdmin(t, ['game_admin']), await newAdmin(t, ['content_admin'])]; });
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>>;
const person = async (points = 5000): Promise<U> => {
  await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1');
  const u = await newUser(t);
  if (points) await t.db.query(`INSERT INTO play_entries (user_id, amount, balance_after, kind, game_key, reference) VALUES ($1, $2, 0, 'daily', 'play_points', 'test')`, [u.userId, points]);
  return u;
};
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const no = async (code: string, u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.equal(r.body?.error?.code, code, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); };
const balance = async (u: U) => ((await t.db.one('SELECT balance FROM play_accounts WHERE user_id = $1', [u.userId]))?.balance ?? 0) as number;
const play = () => t.app.get(Play);
/** A moment at the start of a round far in the future, so that tests never meet each other or the clock. */
let round = 1;
const opening = (seconds = 20) => { const whole = seconds * 1000 + SHOW_MS; return (Math.floor(Date.now() / whole) + 1000 * round++) * whole; };

test('free play points once a day; asking again or many times at once changes nothing', async () => {
  const u = await person(0);
  assert.deepEqual([(await ok(u, 'GET', '/play')).balance, (await ok(u, 'GET', '/play')).daily.taken], [0, false]);
  await Promise.all([1, 2, 3, 4].map(() => ok(u, 'POST', '/play/daily')));
  const v = await ok(u, 'POST', '/play/daily');
  assert.deepEqual([v.balance, v.daily.taken, v.games.length], [5000, true, 12]);
  assert.deepEqual((await ok(u, 'GET', '/play/history')).map((x: any) => [x.kind, x.amount]), [['daily', 5000]]);
});

test('play points are apart from coins, and only entries change them', async () => {
  const u = await person(), sql = (q: string) => t.db.query(q, [u.userId]);
  await assert.rejects(sql('UPDATE play_accounts SET balance = 999999 WHERE user_id = $1'), /only through entries/);
  await assert.rejects(sql('UPDATE play_entries SET amount = 9 WHERE user_id = $1'));
  await assert.rejects(sql('DELETE FROM play_entries WHERE user_id = $1'));
  await assert.rejects(sql(`INSERT INTO play_entries (user_id, amount, balance_after, kind, game_key, reference) VALUES ($1, -5001, 0, 'bet', 'dawat', 'x')`), /play_accounts_balance_check/);
  const refs = await t.db.query(`SELECT DISTINCT c.confrelid::regclass::text AS to FROM pg_constraint c WHERE c.contype = 'f' AND c.conrelid::regclass::text LIKE 'play\\_%' AND c.conrelid::regclass::text <> 'play_purchases'`);
  assert.deepEqual(refs.map((r) => r.to).sort(), ['games', 'play_rounds', 'users'], 'no link to wallets, gifts or orders');
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM ledger_entries'))!.n, 0);
});

test('a round: choices, one result for everybody, winners paid once', async () => {
  const [a, b, c] = [await person(), await person(), await person()], at = opening();
  const put = (u: U, spot: string, amount: number, requestId = randomUUID(), now = at + 1000) => play().bet('dawat', u.userId, { number: at, spot, amount, requestId }, now);
  const same = randomUUID();
  await Promise.all([put(a, 'samosa', 100, same), put(a, 'samosa', 100, same), put(a, 'samosa', 100, same)]);
  assert.equal(await balance(a), 4900, 'one request counts once');
  for (const s of ROUND_GAMES.dawat.spots) await put(b, s.id, 100);
  const v = await put(c, 'mango', 50);
  assert.deepEqual([v.phase, v.result, v.won, v.mine, v.totals.mango, v.totals.samosa], ['open', null, null, { mango: 50 }, 150, 200]);
  await assert.rejects(put(a, 'samosa', 10, randomUUID(), at + 20_000), /round is over/);
  await assert.rejects(play().bet('dawat', a.userId, { number: at - 29_000, spot: 'samosa', amount: 10, requestId: randomUUID() }, at), /round is over/);
  await assert.rejects(put(a, 'pizza', 10), /no such place/);
  await assert.rejects(put(a, 'samosa', 9), /least is 10/);
  await assert.rejects(put(a, 'samosa', 4901), /at most 5000/);
  await assert.rejects(put(b, 'samosa', 4201), /at most 5000/);
  // Everybody asks at the same moment, and the server's own job as well.
  const seen = await Promise.all([play().round('dawat', a.userId, at + 20_001), play().round('dawat', b.userId, at + 20_001), play().round('dawat', c.userId, at + 20_001), play().tick(at + 20_001)]) as any[];
  const win = seen[0].result.win[0], pay = ROUND_GAMES.dawat.spots.find((s) => s.id === win)!.pay;
  assert.ok(seen.slice(0, 3).every((x) => x.result.win[0] === win && x.phase === 'result'));
  assert.equal(await balance(b), 5000 - 800 + pay, 'who chose everything gets the winner’s pay once');
  assert.equal(await balance(a), 4900 + (win === 'samosa' ? 500 : 0));
  assert.equal((await play().round('dawat', b.userId, at + 20_500)).won, pay);
  await play().tick(at + 60_000);
  assert.equal(await balance(b), 5000 - 800 + pay);
  await assert.rejects(t.db.query(`UPDATE play_rounds SET result = '{"win":["mango"]}' WHERE game_key = 'dawat' AND number = $1`, [at]), /final/);
  assert.equal((await play().round('dawat', a.userId, at + 29_001)).past[0], win);
});

test('stakes are paid out even when everybody has gone, and a choice never comes in after the draw', async () => {
  const people = await Promise.all([person(), person()]), at = opening(), spots = ROUND_GAMES.teen_haath.spots.map((s) => s.id);
  for (const u of people) for (const spot of spots) await play().bet('teen_haath', u.userId, { number: at, spot, amount: 100, requestId: randomUUID() }, at + 1);
  await play().tick(at + 19_000);
  assert.equal(await balance(people[0]), 4700, 'not before the end');
  await Promise.all([play().tick(at + 20_000), play().tick(at + 20_000), play().tick(at + 20_000)]);
  for (const u of people) assert.equal(await balance(u), 4990);
  await assert.rejects(play().bet('teen_haath', people[0].userId, { number: at, spot: 'a', amount: 10, requestId: randomUUID() }, at + 100), /round is over/, 'even with a clock that is behind');
  const r = (await t.db.one(`SELECT result FROM play_rounds WHERE game_key = 'teen_haath' AND number = $1`, [at]))!.result;
  assert.equal(new Set(r.show.hands.flat()).size, 9);
});

test('over HTTP: the running round, too few points, closed games', async () => {
  const u = await person(20), v = await ok(u, 'GET', '/play/rounds/dawat_pro');
  assert.equal(v.spots.length, 14);
  assert.ok(v.remainingMs <= 20_000);
  await no('invalid_input', u, 'GET', '/play/rounds/ludo');
  if (v.phase === 'open' && v.remainingMs > 2000) await no('few_points', u, 'POST', '/play/rounds/dawat_pro/bets', { number: v.number, spot: 'sweet', amount: 30, requestId: randomUUID() });
  assert.equal((await http(t.app, 'GET', '/v1/play')).status, 401);
  await t.db.query(`UPDATE games SET enabled = false WHERE key = 'dawat_pro'`);
  await no('game_closed', u, 'GET', '/play/rounds/dawat_pro');
  assert.ok(!(await ok(u, 'GET', '/play')).games.some((g: any) => g.game === 'dawat_pro'));
  await t.db.query(`UPDATE games SET enabled = true WHERE key = 'dawat_pro'`);
});

test('greedy dawat line: one spin for one request, and the books agree', async () => {
  const u = await person(), requestId = randomUUID(), first = await ok(u, 'POST', '/play/line', { amount: 10, lines: 5, requestId });
  assert.deepEqual((await ok(u, 'POST', '/play/line', { amount: 10, lines: 5, requestId })), first);
  assert.equal(first.balance, 4950 + first.won);
  for (let i = 0; i < 60; i++) await play().spin(u.userId, { amount: 10, lines: 5, requestId: randomUUID() });
  const s = (await t.db.one('SELECT sum(amount * lines)::bigint AS put, sum(won)::bigint AS won FROM play_spins WHERE user_id = $1', [u.userId]))!;
  assert.equal(await balance(u), 5000 - s.put + s.won);
  await no('round_limit', u, 'POST', '/play/line', { amount: 1001, lines: 5, requestId: randomUUID() });
  await no('invalid_input', u, 'POST', '/play/line', { amount: 10, lines: 6, requestId: randomUUID() });
  assert.equal((await ok(u, 'GET', '/play/line')).lines.length, 5);
});

const table = async (...people: U[]) => {
  const { id } = await ok(people[0], 'POST', '/games/tables', { game: 'teenpatti', mode: 'simple' });
  for (const p of people.slice(1)) await ok(p, 'POST', `/games/tables/${id}/join`);
  return id as string;
};
const core = async (id: string) => (await t.db.one('SELECT state FROM game_sessions WHERE id = $1', [id]))!.state.core;

test('teen patti pro: play points go to the table and come back; cards stay secret; no ranking points', async () => {
  const [a, b, c, poor] = [await person(), await person(), await person(), await person(999)];
  await no('few_points', poor, 'POST', '/games/tables', { game: 'teenpatti', mode: 'simple' });
  const id = await table(a, b, c);
  await no('few_points', poor, 'POST', `/games/tables/${id}/join`);
  assert.equal(await balance(a), 5000, 'nothing is taken before the start');
  await ok(a, 'POST', `/games/tables/${id}/start`);
  assert.deepEqual([await balance(a), await balance(b), await balance(c)], [4000, 4000, 4000]);
  const by = [a, b, c];
  let s = await core(id);
  const first = by[s.turn], v = await ok(first, 'POST', `/games/tables/${id}/move`, { t: 'see' });
  assert.equal(v.hand.length, 3);
  const other = await ok(by[(s.turn + 1) % 3], 'GET', `/games/tables/${id}`);
  assert.equal(other.hand, null);
  for (const card of s.hands.flat()) assert.ok(!JSON.stringify(other).includes(`"${card}"`), 'no card of anybody is sent');
  await ok(first, 'POST', `/games/tables/${id}/move`, { t: 'chaal', raise: true });
  s = await core(id);
  await ok(first, 'POST', `/games/tables/${id}/leave`);
  assert.equal(await balance(first), 4000 + s.stacks[by.indexOf(first)], 'what is left comes back at once; the stake stays in the pot');
  while ((await t.db.one('SELECT status FROM game_sessions WHERE id = $1', [id]))!.status === 'playing') {
    const now = await core(id);
    await ok(by[now.turn], 'POST', `/games/tables/${id}/move`, now.packed.filter((x: boolean) => !x).length === 2 && now.hand % 2 ? { t: 'show' } : { t: 'chaal', raise: true }).catch(() => ok(by[now.turn], 'POST', `/games/tables/${id}/move`, { t: 'chaal', raise: false }));
  }
  assert.equal(await balance(a) + await balance(b) + await balance(c), 15_000);
  assert.equal((await t.db.one('SELECT sum(points)::int AS n FROM game_players WHERE session_id = $1', [id]))!.n, 0);
  const end = await ok(a, 'GET', `/games/tables/${id}`);
  assert.equal(end.status, 'finished');
});

test('teen patti pro: time over packs; points used elsewhere cost the seat; a stopped table gives everything back', async () => {
  const [a, b, c] = [await person(1500), await person(), await person()], id = await table(b, a, c);
  await t.db.query(`INSERT INTO play_entries (user_id, amount, balance_after, kind, game_key, reference) VALUES ($1, -600, 0, 'bet', 'dawat', 'x')`, [a.userId]);
  await ok(b, 'POST', `/games/tables/${id}/start`);
  let s = await core(id);
  assert.deepEqual([s.players, await balance(a), (await ok(a, 'GET', '/games')).current], [[b.userId, c.userId], 900, null]);
  const slow = s.turn;
  await t.app.get(Games).tick(Date.now() + 26_000);
  s = await core(id);
  assert.deepEqual([s.hand, s.last.winners], [2, [1 - slow]]);
  await http(t.app, 'POST', `/v1/admin/games/matches/${id}/stop`, { cookie: admin.cookie, body: { reason: 'Testing a stop' } });
  assert.deepEqual([await balance(b), await balance(c)], [5000, 5000]);
});

test('administrators see the chances and set limits, but never a result; games of chance stay out of tournaments', async () => {
  const as = (a: typeof admin, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });
  assert.equal((await as(content, 'GET', '/games/play')).status, 403);
  const d = (await as(admin, 'GET', '/games/play')).body;
  assert.deepEqual(d.games.map((g: any) => g.game), ['lucky_wheel', 'dice', 'teen_haath', 'dawat', 'dawat_pro', 'sher_baaz', 'andar_bahar', 'saat', 'phal', 'gaari', 'ghora', 'dawat_line']);
  assert.ok(d.games[3].staked > 0 && d.games[3].chances.length === 8);
  const put = (game: string, config: object, enabled = true) => as(admin, 'PUT', `/games/play/${game}`, { enabled, config });
  assert.equal((await put('dawat', { seconds: 30, minBet: 20, maxRound: 200 })).status, 204);
  assert.equal((await put('dawat', { seconds: 30, minBet: 300, maxRound: 200 })).body.error.code, 'invalid_input');
  assert.equal((await put('dawat', { seconds: 30, minBet: 20, maxRound: 200, winner: 'mango' })).body.error.code, 'invalid_input');
  assert.equal((await put('dawat_line', { minBet: 5, maxRound: 500 })).status, 204);
  assert.equal((await as(admin, 'PUT', '/games/play/daily', { daily: 700 })).status, 204);
  const u = await person(0);
  assert.equal((await ok(u, 'POST', '/play/daily')).balance, 700);
  assert.equal((await ok(u, 'GET', '/play/rounds/dawat')).minBet, 20);
  assert.ok((await t.db.one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'game.configured'`))!.n >= 3);
  await no('invalid_input', u, 'GET', '/rankings/players?period=weekly&game=teenpatti');
  assert.equal((await as(admin, 'PUT', '/games/settings/teenpatti', { enabled: true, config: { points: [30, 15, 8, 4] } })).body.error.code, 'invalid_input');
  assert.equal((await as(admin, 'PUT', '/games/settings/teenpatti', { enabled: true, config: { modes: ['simple'], seconds: 20 } })).status, 204);
});
