import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { Events } from '../src/events/events.js';
import { Games } from '../src/games/games.js';
import { Live, type Outgoing } from '../src/rooms/live.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, game: Awaited<ReturnType<typeof newAdmin>>, content: typeof game;
const sent: Outgoing[] = [];
before(async () => {
  t = await setup();
  [game, content] = [await newAdmin(t, ['game_admin']), await newAdmin(t, ['content_admin'])];
  const live = t.app.get(Live), publish = live.publish.bind(live);
  live.publish = async (out) => { sent.push(...out); await publish(out); };
});
after(() => t.close());

type U = Awaited<ReturnType<typeof newUser>>;
const person = async (name: string): Promise<U> => {
  await t.app.get(Limiter).redis.del('rl:otp:ip:127.0.0.1', 'rl:otpv:ip:127.0.0.1');
  const u = await newUser(t);
  await t.db.query('UPDATE profiles SET display_name = $2 WHERE user_id = $1', [u.userId, name]);
  return u;
};
const call = (u: U, method: string, path: string, body?: object) => http(t.app, method, `/v1${path}`, { token: u.accessToken, body });
const ok = async (u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const no = async (code: string, u: U, method: string, path: string, body?: object) => { const r = await call(u, method, path, body); assert.equal(r.body?.error?.code, code, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); };
const as = (a: typeof game, method: string, path: string, body?: object) => http(t.app, method, `/v1/admin${path}`, { cookie: a.cookie, body });
const done = async (method: string, path: string, body?: object) => { const r = await as(game, method, path, body); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const refused = async (code: string, method: string, path: string, body?: object) => { const r = await as(game, method, path, body); assert.equal(r.body?.error?.code, code, `${r.status} ${JSON.stringify(r.body)}`); };
/** The server's clock, some seconds from now. */
const tick = (seconds = 0) => t.app.get(Games).tick(Date.now() + seconds * 1000);
const table = (u: U, g: string, mode: string, more: object = {}) => ok(u, 'POST', '/games/tables', { game: g, mode, ...more });
const start = async (g: string, mode: string, ...people: U[]) => {
  const { id } = await table(people[0], g, mode);
  for (const p of people.slice(1)) await ok(p, 'POST', `/games/tables/${id}/join`);
  await ok(people[0], 'POST', `/games/tables/${id}/start`);
  return id as string;
};
const core = async (id: string) => (await t.db.one('SELECT state FROM game_sessions WHERE id = $1', [id]))!.state.core;
const change = (id: string, change: object) => t.db.query(`UPDATE game_sessions SET state = jsonb_set(state, '{core}', state->'core' || $2::jsonb) WHERE id = $1`, [id, JSON.stringify(change)]);
/** Plays cards until each made some moves of their own, then gives the first player one last card that fits. */
const cardGame = async (winner: U, ...others: U[]) => {
  const id = await start('mini', 'cards', winner, ...others), all = [winner, ...others];
  for (let n = 0; n < all.length * 2; n++) {
    const u = all[(await core(id)).turn];
    await ok(u, 'POST', `/games/tables/${id}/move`, { t: 'draw' });
    await ok(u, 'POST', `/games/tables/${id}/move`, { t: 'pass' });
  }
  const s = await core(id);
  await change(id, { turn: 0, drew: false, color: 'r', pile: ['r7'], hands: [['r1'], ...s.hands.slice(1)] });
  return { id, end: await ok(winner, 'POST', `/games/tables/${id}/move`, { t: 'play', i: 0 }) };
};

test('ludo at a public table: one table at a time, turns, a hidden result until it happens, leaving', async () => {
  const [ali, sana, zara] = [await person('Ali'), await person('Sana'), await person('Zara')];
  assert.deepEqual((await ok(ali, 'GET', '/games')).games.map((g: any) => [g.game, g.modes.length]), [['ludo', 2], ['trivia', 3], ['word', 3], ['mini', 13], ['teenpatti', 3]]);
  const { id } = await table(ali, 'ludo', 'classic');
  await no('at_a_table', ali, 'POST', '/games/tables', { game: 'ludo', mode: 'quick' });
  await no('few_players', ali, 'POST', `/games/tables/${id}/start`);
  assert.deepEqual((await ok(sana, 'GET', '/games/tables')).map((x: any) => [x.id, x.players[0].name]), [[id, 'Ali']]);
  sent.length = 0;
  await ok(sana, 'POST', `/games/tables/${id}/join`);
  await ok(sana, 'POST', `/games/tables/${id}/join`); // twice is the same
  assert.deepEqual([...new Set(sent.flatMap((o) => ('users' in o ? o.users : [])))].sort(), [ali.userId, sana.userId].sort());
  await no('not_table_host', sana, 'POST', `/games/tables/${id}/start`);
  let v = await ok(ali, 'POST', `/games/tables/${id}/start`);
  assert.deepEqual([v.status, v.state.turn, v.players.length], ['playing', 0, 2]);
  assert.ok(v.remainingMs > 20_000 && v.remainingMs <= 25_000);
  await no('game_started', zara, 'POST', `/games/tables/${id}/join`);
  await no('not_found', zara, 'GET', `/games/tables/${id}`);
  await no('not_at_table', zara, 'POST', `/games/tables/${id}/move`, { t: 'roll' });
  await no('illegal_move', sana, 'POST', `/games/tables/${id}/move`, { t: 'roll' });
  await no('invalid_input', ali, 'POST', `/games/tables/${id}/move`, { t: 'roll', dice: 6 });
  v = await ok(ali, 'POST', `/games/tables/${id}/move`, { t: 'roll' });
  const { move } = (await t.db.one('SELECT move FROM game_moves WHERE session_id = $1', [id]))!;
  assert.equal(v.state.last, `${ali.userId}:${move.dice}`);
  assert.equal((await ok(ali, 'GET', '/games')).current.id, id);
  await ok(sana, 'POST', `/games/tables/${id}/leave`);
  v = await ok(ali, 'GET', `/games/tables/${id}`);
  assert.deepEqual([v.status, v.players.map((p: any) => [p.place, p.points, p.out])], ['finished', [[1, 0, false], [null, 0, true]]], 'a win because the other left at once gives no points');
  assert.equal((await ok(ali, 'GET', '/games')).current, null);
});

test('time over: the server plays the turn, and removes a player who stays away', async () => {
  const [ali, sana, zara] = [await person('Ali'), await person('Sana'), await person('Zara')];
  const id = await start('mini', 'cards', ali, sana, zara);
  await tick(10);
  assert.equal((await core(id)).turn, 0, 'still time');
  await change(id, { color: 'r', pile: ['r7'], hands: [['r1', 'g2'], ['r2', 'g3'], ['r3', 'g4']] });
  await tick(26);
  const s = await core(id);
  assert.deepEqual([s.turn, s.pile.at(-1), (await t.db.one('SELECT automatic FROM game_moves WHERE session_id = $1', [id]))!.automatic], [1, 'r1', true]);
  await t.db.query(`UPDATE game_sessions SET deadline = now() + interval '25 seconds' WHERE id = $1`, [id]);
  await ok(sana, 'POST', `/games/tables/${id}/move`, { t: 'play', i: 0 });
  await ok(zara, 'POST', `/games/tables/${id}/move`, { t: 'play', i: 0 });
  await Promise.all([tick(26), tick(26), tick(26)]); // several servers at once
  assert.deepEqual([(await core(id)).out, (await core(id)).turn], [[ali.userId], 1], 'the second missed turn');
  assert.equal((await ok(ali, 'GET', '/games')).current, null, 'free to play elsewhere');
  const left = (await t.db.one('SELECT deadline FROM game_sessions WHERE id = $1', [id]))!.deadline;
  await ok(zara, 'POST', `/games/tables/${id}/leave`);
  assert.equal((await ok(sana, 'GET', `/games/tables/${id}`)).status, 'finished');
  assert.ok(left);
});

test('quick play: two people pressing together meet, and the table starts by itself', async () => {
  const people: U[] = [];
  for (const n of ['Ali', 'Sana', 'Zara', 'Bilal', 'Hamza']) people.push(await person(n));
  const seats = await Promise.all(people.slice(0, 2).map((u) => ok(u, 'POST', '/games/quick', { game: 'ludo', mode: 'quick' })));
  const id = seats[0].id;
  assert.equal(seats[1].id, id);
  await tick(5);
  assert.equal((await ok(people[0], 'GET', `/games/tables/${id}`)).status, 'waiting');
  await tick(16);
  assert.equal((await ok(people[0], 'GET', `/games/tables/${id}`)).status, 'playing');
  // A person who blocked somebody does not meet them.
  await ok(people[3], 'PUT', `/people/${people[2].userId}/block`);
  const alone = await ok(people[2], 'POST', '/games/quick', { game: 'ludo', mode: 'quick' }), other = await ok(people[3], 'POST', '/games/quick', { game: 'ludo', mode: 'quick' });
  assert.notEqual(alone.id, other.id);
  assert.deepEqual((await ok(people[4], 'GET', '/games/tables')).length, 2);
  await no('contact_refused', people[2], 'POST', `/games/tables/${other.id}/join`);
  await tick(11 * 60);
  assert.equal((await ok(people[2], 'GET', `/games/tables/${alone.id}`)).status, 'cancelled', 'nobody came');
  for (const u of people.slice(0, 2)) await ok(u, 'POST', `/games/tables/${id}/leave`);
});

test('trivia in Urdu for two: hidden answers, places, points, the ranking, a voided match', async () => {
  const [ali, sana] = [await person('Ali'), await person('Sana')];
  const { id } = await table(ali, 'trivia', 'easy', { language: 'ur' });
  await ok(sana, 'POST', `/games/tables/${id}/join`);
  sent.length = 0;
  let v = await ok(ali, 'POST', `/games/tables/${id}/start`);
  assert.deepEqual([v.state.total, v.state.choices.length, v.state.answer], [10, 4, null]);
  assert.match(v.state.question, /[\u0600-\u06ff]/);
  for (let i = 0; i < 10; i++) {
    const q = (await core(id)).questions[i];
    assert.ok(!sent.some((o) => 'users' in o && (o.event as any).table?.state?.index === i && (o.event as any).table.state.phase === 'question' && (o.event as any).table.state.answer), 'no phone hears the answer early');
    await ok(ali, 'POST', `/games/tables/${id}/move`, { t: 'answer', index: i, answer: q.answer });
    v = await ok(sana, 'POST', `/games/tables/${id}/move`, { t: 'answer', index: i, answer: i < 3 ? q.answer : q.choices.find((c: string) => c !== q.answer) });
    assert.deepEqual([v.state.phase, v.state.answer, v.state.right.length], ['reveal', q.answer, i < 3 ? 2 : 1]);
    await tick(5);
    // The clock really goes on; only this test jumps.
    await t.db.query(`UPDATE game_sessions SET state = jsonb_set(state, '{core,since}', to_jsonb($2::bigint)) WHERE id = $1`, [id, Date.now()]);
  }
  v = await ok(ali, 'GET', `/games/tables/${id}`);
  assert.deepEqual([v.status, v.players.map((p: any) => [p.place, p.points])], ['finished', [[1, 30], [2, 15]]]);
  const board = await ok(sana, 'GET', '/rankings/players?period=week&game=trivia');
  assert.deepEqual([board.items.map((x: any) => [x.name, x.score]), board.mine.place], [[['Ali', 30], ['Sana', 15]], 2]);
  assert.equal((await ok(sana, 'GET', '/rankings/players?period=week&game=ludo')).items.length, 0);
  assert.deepEqual((await ok(sana, 'GET', '/games/history')).map((h: any) => [h.game, h.place, h.points, h.players]), [['trivia', 2, 15, 2]]);

  await refused('invalid_input', 'POST', `/games/matches/${id}/void`, { reason: 'x' });
  await done('POST', `/games/matches/${id}/void`, { reason: 'Played with two phones' });
  await refused('already_voided', 'POST', `/games/matches/${id}/void`, { reason: 'Played with two phones' });
  assert.equal((await ok(sana, 'GET', '/rankings/players')).items.length, 0);
  assert.equal((await t.db.one(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'game.match_voided'`))!.n, 1);
});

test('practice alone gives no points, and new questions come first', async () => {
  const ali = await person('Ali'), id = await start('word', 'mixed', ali), first = (await core(id)).questions.map((q: any) => q.id);
  const word = (await core(id)).questions[0].answer;
  const wrong = await ok(ali, 'POST', `/games/tables/${id}/move`, { t: 'answer', index: 0, answer: 'zzz' });
  assert.deepEqual([wrong.state.mine.right, wrong.state.phase], [false, 'question']);
  assert.equal((await ok(ali, 'POST', `/games/tables/${id}/move`, { t: 'answer', index: 0, answer: word.toLowerCase() })).state.phase, 'reveal');
  await ok(ali, 'POST', `/games/tables/${id}/leave`);
  const again = await start('word', 'mixed', ali);
  assert.deepEqual((await core(again)).questions.filter((q: any) => first.includes(q.id)), []);
  await ok(ali, 'POST', `/games/tables/${again}/leave`);
  assert.equal((await t.db.one('SELECT coalesce(sum(points), 0)::int AS n FROM game_players WHERE user_id = $1', [ali.userId]))!.n, 0);
});

test('a table in a room: only for people inside, and the room hears about it', async () => {
  const [ali, sana, zara] = [await person('Ali'), await person('Sana'), await person('Zara')];
  const room = (await ok(ali, 'POST', '/rooms', { title: 'Game Night', category: 'game', visibility: 'public', seatCount: 8 })).id;
  await no('not_in_room', ali, 'POST', '/games/tables', { game: 'mini', mode: 'truth', roomId: room });
  for (const u of [ali, sana]) await ok(u, 'POST', `/rooms/${room}/join`, {});
  sent.length = 0;
  const { id } = await table(ali, 'mini', 'truth', { roomId: room });
  assert.ok(sent.some((o) => 'roomId' in o && 'event' in o && o.event.type === 'game_table' && (o.event as any).person.name === 'Ali'));
  assert.equal((await ok(sana, 'GET', `/games/tables?roomId=${room}`)).length, 1);
  assert.ok(!(await ok(zara, 'GET', '/games/tables')).some((x: any) => x.id === id));
  await no('not_in_room', zara, 'GET', `/games/tables?roomId=${room}`);
  await no('not_in_room', zara, 'POST', `/games/tables/${id}/join`);
  await ok(sana, 'POST', `/games/tables/${id}/join`);
  await ok(ali, 'POST', `/games/tables/${id}/start`);
  const who = [ali, sana][(await core(id)).turn];
  const v = await ok(who, 'POST', `/games/tables/${id}/move`, { t: 'choose', kind: 'dare' });
  assert.equal(v.state.kind, 'dare');
  await done('POST', `/games/matches/${id}/stop`, { reason: 'Somebody was insulted' });
  assert.deepEqual((await ok(ali, 'GET', `/games/tables/${id}`)).status, 'cancelled');
  await refused('match_over', 'POST', `/games/matches/${id}/stop`, { reason: 'Somebody was insulted' });
});

test('friends can be invited, others cannot; a deleted account leaves the waiting table', async () => {
  const [ali, sana] = [await person('Ali'), await person('Sana')], { id } = await table(ali, 'ludo', 'classic');
  await no('friends_only', ali, 'POST', `/games/tables/${id}/invite`, { userId: sana.userId });
  await ok(ali, 'PUT', `/people/${sana.userId}/friend`); await ok(sana, 'PUT', `/people/${ali.userId}/friend`);
  await ok(ali, 'POST', `/games/tables/${id}/invite`, { userId: sana.userId });
  await ok(ali, 'POST', `/games/tables/${id}/invite`, { userId: sana.userId });
  assert.deepEqual((await t.db.query(`SELECT data FROM notifications WHERE user_id = $1 AND kind = 'game_invite'`, [sana.userId])).map((n) => n.data), [{ gameId: id }]);
  await ok(sana, 'POST', `/games/tables/${id}/join`);
  await ok(ali, 'DELETE', '/me');
  assert.deepEqual((await ok(sana, 'GET', `/games/tables/${id}`)).hostId, sana.userId);
  await ok(sana, 'POST', `/games/tables/${id}/leave`);
});

test('points: a daily limit, a tournament over game points with its reward, and a cheating report', async () => {
  const [ali, sana] = [await person('Ali'), await person('Sana')], config = (await done('GET', '/games')).games.find((g: any) => g.game === 'mini').config;
  await done('PUT', '/games/settings/mini', { enabled: true, config: { ...config, dailyCounted: 2 } });
  await refused('invalid_input', 'PUT', '/games/settings/mini', { enabled: true, config: { ...config, points: [1, 2, 3, 4] } });
  await refused('invalid_input', 'PUT', '/games/settings/mini', { enabled: true, config: { ...config, modes: ['roulette'] } });
  assert.equal((await as(content, 'GET', '/games')).status, 403);

  const badge = (await t.db.one(`INSERT INTO badges (name, eligibility) VALUES ('Champion', 'event') RETURNING id`))!.id;
  const at = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
  const body = { title: 'Card Cup', titleUr: '', description: '', descriptionUr: '', kind: 'game', board: 'players', startsAt: at(1), endsAt: at(600), repeats: false, rules: { games: ['mini'], minScore: 40 }, rewards: [{ from: 1, to: 1, kind: 'badges', itemId: badge, days: 7 }], bannerId: null };
  await refused('invalid_input', 'POST', '/events', { ...body, rules: { categories: ['love'] } });
  await refused('invalid_input', 'POST', '/events', { ...body, board: 'givers' });
  const { id: cup } = await done('POST', '/events', body);
  await done('POST', `/events/${cup}/publish`, {});
  const rewrite = async (sql: string) => { await t.owner.query('BEGIN'); await t.owner.query('SET LOCAL session_replication_role = replica'); await t.owner.query(sql); await t.owner.query('COMMIT'); };
  await rewrite(`UPDATE events SET starts_at = now() - interval '1 minute' WHERE id = '${cup}'`);

  const games: Awaited<ReturnType<typeof cardGame>>[] = [];
  for (let i = 0; i < 3; i++) games.push(await cardGame(ali, sana));
  assert.deepEqual(games.map((g) => g.end.players.map((p: any) => p.points)), [[30, 15], [30, 15], [0, 0]], 'the third game of the day gives nothing');
  const running = await ok(sana, 'GET', `/events/${cup}`);
  assert.deepEqual([running.items.map((x: any) => x.score), running.mine.place], [[60, 30], 2]);
  await rewrite(`UPDATE events SET ends_at = now() - interval '2 minutes', starts_at = now() - interval '1 hour' WHERE id = '${cup}'; UPDATE game_sessions SET finished_at = finished_at - interval '3 minutes'`);
  await t.app.get(Events).settleDue();
  const bags = await Promise.all([ali, sana].map((u) => ok(u, 'GET', '/me/bag')));
  assert.deepEqual(bags.map((b) => b.map((x: any) => x.name)), [['Champion'], []]);

  const report = (u: U, more: object) => call(u, 'POST', '/reports', { kind: 'cheating', userId: ali.userId, gameId: games[0].id, details: 'He sees my cards', ...more });
  assert.equal((await report(await person('Stranger'), {})).status, 404);
  assert.equal((await report(sana, {})).status, 201);
  assert.equal((await report(sana, {})).body.error.code, 'already_reported');
  const m = await done('GET', `/games/matches/${games[0].id}`);
  assert.deepEqual([m.players.map((p: any) => [p.name, p.moves]), m.moves.length, m.reports.length], [[['Ali', 5], ['Sana', 4]], 9, 1]);
  assert.equal((await done('GET', `/games/matches?game=mini&status=finished&user=${ali.userId}`)).total, 3);
  assert.equal((await done('GET', '/games')).cheatingReports, 1);
  await done('PUT', '/games/settings/mini', { enabled: false, config });
  await no('game_closed', sana, 'POST', '/games/tables', { game: 'mini', mode: 'cards' });
  assert.ok(!(await ok(sana, 'GET', '/games')).games.some((g: any) => g.game === 'mini'));
});

test('questions: adding many, no doubles, checks, editing, and too few of them', async () => {
  const q = { game: 'trivia', language: 'en', difficulty: 2, question: 'Which one is a fruit?', choices: ['Apple', 'Chair'], answer: 'Apple' }, w = { game: 'word', language: 'en', difficulty: 1, question: 'You sit on it', choices: [], answer: 'CHAIR' };
  assert.deepEqual(await done('POST', '/games/questions', { items: [q, w, q] }), { added: 2, skipped: 1 });
  for (const broken of [{ ...q, answer: 'Table' }, { ...q, choices: ['Apple'] }, { ...q, choices: ['Apple', 'Apple'] }, { ...w, answer: 'two words' }, { ...w, answer: 'aaa' }, { ...w, answer: 'ab' }, { ...w, choices: ['x'] }]) await refused('invalid_input', 'POST', '/games/questions', { items: [broken] });
  const found = await done('GET', '/games/questions?game=trivia&q=fruit%3F');
  assert.equal(found.total, 1);
  await done('PUT', `/games/questions/${found.items[0].id}`, { ...q, active: false });
  await refused('game_fixed', 'PUT', `/games/questions/${found.items[0].id}`, w);
  assert.equal((await done('GET', '/games/questions?game=trivia&active=false')).total, 1);
  await t.owner.query(`UPDATE game_questions SET active = false WHERE game_key = 'word' AND language = 'ur' AND difficulty > 2`);
  const ali = await person('Ali'), { id } = await table(ali, 'word', 'hard', { language: 'ur' });
  await no('few_questions', ali, 'POST', `/games/tables/${id}/start`);
  await ok(ali, 'POST', `/games/tables/${id}/leave`);
});

test('the blind box is free, opens once a day and shows its chances', async () => {
  const ali = await person('Ali'), sana = await person('Sana');
  assert.deepEqual([(await ok(ali, 'GET', '/blind-box')).open, (await ok(ali, 'GET', '/games')).blindBox], [false, false]);
  await no('box_closed', ali, 'POST', '/blind-box/open');
  await refused('box_empty', 'PUT', '/games/blind-box/open', { enabled: true });
  const frame = (await t.db.one(`INSERT INTO frames (name, eligibility) VALUES ('Box Frame', 'event') RETURNING id`))!.id, shop = (await t.db.one(`INSERT INTO frames (name, price_coins) VALUES ('Shop Frame', 100) RETURNING id`))!.id;
  const win = { name: 'Frame for 7 days', weight: 1, kind: 'frames', itemId: frame, days: 7 }, none = { name: 'Nothing today', weight: 3, kind: null, itemId: null, days: null };
  await refused('not_an_event_item', 'PUT', '/games/blind-box', { rewards: [{ ...win, itemId: shop }], reason: 'First rewards' });
  await done('PUT', '/games/blind-box', { rewards: [win, none], reason: 'First rewards' });
  await done('PUT', '/games/blind-box/open', { enabled: true });
  const seen = await ok(ali, 'GET', '/blind-box');
  assert.deepEqual([seen.total, seen.rewards.map((r: any) => [r.itemName, r.weight]), seen.today], [4, [['Box Frame', 1], ['', 3]], null]);
  await refused('box_empty', 'PUT', '/games/blind-box', { rewards: [none], reason: 'Only empty ones' });
  await done('PUT', '/games/blind-box', { rewards: [win], reason: 'Always a frame' });
  const five = await Promise.all(Array.from({ length: 5 }, () => ok(ali, 'POST', '/blind-box/open')));
  assert.deepEqual(five.map((r) => r.itemName), Array(5).fill('Box Frame'));
  assert.equal((await ok(ali, 'GET', '/me/bag')).length, 1, 'pressed five times, given once');
  assert.equal((await ok(ali, 'GET', '/blind-box')).today.itemName, 'Box Frame');
  // The next day the frame lasts longer; one that is already permanent is not given twice.
  const tomorrow = async (u: U) => { await t.owner.query('BEGIN'); await t.owner.query('SET LOCAL session_replication_role = replica'); await t.owner.query('UPDATE game_rewards SET opened_on = opened_on - 1 WHERE user_id = $1', [u.userId]); await t.owner.query('COMMIT'); };
  await tomorrow(ali);
  await ok(ali, 'POST', '/blind-box/open');
  assert.ok(+new Date((await ok(ali, 'GET', '/me/bag'))[0].expiresAt) > Date.now() + 13 * 86_400_000);
  await done('PUT', '/games/blind-box', { rewards: [{ ...win, days: null }], reason: 'For ever' });
  await ok(sana, 'POST', '/blind-box/open');
  await tomorrow(sana);
  assert.equal((await ok(sana, 'POST', '/blind-box/open')).already, true);
  assert.equal((await ok(sana, 'GET', '/me/bag')).length, 1);
  const box = await done('GET', '/games/blind-box');
  assert.deepEqual([box.rewards[0].given, box.last.length], [2, 4]);
  assert.equal((await t.db.one('SELECT count(*)::int AS n FROM ledger_transactions'))!.n, 0, 'games and boxes never touch money');
});
