import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chessMoves, draughtsMoves, JUMPS, ticket, type CarromState, type ChessState, type DraughtsState, type FourState, type MemoryState, type RpsState, type SnakesState, type TambolaState, type TicState } from '../src/games/board-engines.js';
import { aim, rack, slide } from '../src/games/carrom.js';
import { IllegalMove, TURN_GAMES, type Base, type Ctx, type Engine } from '../src/games/engines.js';

const seeded = (seed: number): Ctx => ({ now: 0, rng: (n) => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n); } });
const c = seeded(4), game = (k: string) => TURN_GAMES[`mini:${k}`];
const play = <S extends Base>(k: string, s: S, ...moves: (number | [number, number])[]) => moves.reduce((x, m) => game(k).move(x, x.players[x.turn], typeof m === 'number' ? { t: 'at', i: m } : { t: 'at', i: m[0], to: m[1] }, c) as S, s);

test('chess: the number of positions after each move is the known one', () => {
  const count = (s: Parameters<typeof chessMoves>[0], depth: number): number => {
    const moves = chessMoves(s);
    if (depth === 1) return moves.length;
    return moves.reduce((n, [i, to]) => n + count(game('shatranj').move({ ...start, ...s } as ChessState, s.turn ? 'b' : 'a', { t: 'at', i, to }, c) as ChessState, depth - 1), 0);
  };
  const start = game('shatranj').init(['a', 'b'], c) as ChessState;
  assert.deepEqual([1, 2, 3].map((d) => count(start, d)), [20, 400, 8902]);
  // A well-known position with castling, en passant and pins. Promotion is always to a queen, which does not matter this early.
  const row = (t: string) => [...t.replace(/\d/g, (n) => '.'.repeat(+n))], hard = { ...start, board: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R'.split('/').flatMap(row) };
  assert.deepEqual([1, 2].map((d) => count(hard, d)), [48, 2039]);
});
test('chess: mate, stalemate, repetition', () => {
  const start = game('shatranj').init(['a', 'b'], c) as ChessState;
  const mate = play('shatranj', start, [53, 45], [12, 28], [54, 38], [3, 39]);
  assert.deepEqual([mate.over, mate.why, game('shatranj').score(mate)], [true, 'mate', [0, 1]]);
  assert.throws(() => play('shatranj', start, [52, 28]), IllegalMove);
  const board = Array<string>(64).fill('.'); board[0] = 'k'; board[18] = 'K'; board[25] = 'Q';
  const still = play('shatranj', { ...start, board, castle: '' }, [25, 9]);
  assert.equal(still.why, 'mate');
  const b2 = Array<string>(64).fill('.'); b2[0] = 'k'; b2[45] = 'K'; b2[34] = 'Q';
  assert.deepEqual([play('shatranj', { ...start, board: b2, castle: '' }, [45, 44]).over, play('shatranj', { ...start, board: b2, castle: '' }, [34, 10]).why], [false, 'stalemate']);
  let s = start;
  for (let i = 0; i < 3 && !s.over; i++) s = play('shatranj', s, ...(s.over ? [] : ([[62, 45], [6, 21], [45, 62], [21, 6]] as [number, number][]).slice(0, i === 2 ? 1 : 4)));
  assert.deepEqual([s.over, s.why, game('shatranj').score(s)], [true, 'draw', [0, 0]]);
});
test('draughts: taking is a must, goes on, and makes a king', () => {
  const s = game('draughts').init(['a', 'b'], c) as DraughtsState, empty = Array<string>(64).fill('.');
  assert.equal(draughtsMoves(s).length, 7);
  const set = (o: Record<number, string>) => { const b = [...empty]; for (const [i, p] of Object.entries(o)) b[+i] = p; return b; };
  let d = { ...s, board: set({ 42: 'w', 33: 'b', 17: 'b', 55: 'w', 5: 'b' }) };
  assert.throws(() => play('draughts', d, [55, 46]), /must take/);
  d = play('draughts', d, [42, 24]);
  assert.deepEqual([d.turn, d.chain], [0, 24]);
  d = play('draughts', d, [24, 10]);
  assert.deepEqual([d.turn, d.board[17], d.board[33]], [1, '.', '.']);
  const k = play('draughts', { ...s, board: set({ 10: 'w', 60: 'b', 23: 'b' }) }, [10, 1]);
  assert.equal(k.board[1], 'W');
  const won = play('draughts', { ...s, board: set({ 26: 'w', 17: 'b' }) }, [26, 8]);
  assert.deepEqual([won.over, game('draughts').score(won)], [true, [1, 0]]);
});
test('four in a line, tic tac toe, and stone paper scissors', () => {
  const f = { ...(game('four').init(['a', 'b'], c) as FourState), turn: 0 };
  const up = play('four', f, 0, 1, 0, 1, 0, 1, 0);
  assert.deepEqual([up.over, up.winner, up.line.length], [true, 0, 4]);
  const slant = play('four', f, 0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3);
  assert.deepEqual([slant.over, slant.winner], [true, 0]);
  assert.throws(() => play('four', f, 0, 0, 0, 0, 0, 0, 0), /full/);
  let t = play('tictac', game('tictac').init(['a', 'b'], c) as TicState, 0, 3, 1, 4, 2);
  assert.deepEqual([t.wins, t.round, t.turn, t.last!.line], [[1, 0], 2, 1, [0, 1, 2]]);
  t = play('tictac', t, 8, 0, 7, 1, 3, 2);
  assert.deepEqual([t.over, t.wins], [true, [2, 0]]);
  let r = play('rps', game('rps').init(['a', 'b'], c) as RpsState, 0);
  assert.ok(!('picks' in game('rps').view(r)) && (game('rps').view(r) as any).chosen === 1, 'the choice stays hidden');
  r = play('rps', r, 2);
  assert.deepEqual([r.last, r.wins], [{ picks: [0, 2], winner: 0 }, [1, 0]]);
  r = play('rps', r, 1, 1, 0, 1, 2, 0, 1, 2);
  assert.deepEqual([r.wins, r.over], [[1, 3], true]);
});
test('snakes, pairs, numbers', () => {
  const dice = (n: number): Ctx => ({ now: 0, rng: () => n - 1 }), go = (s: SnakesState, n: number) => game('snakes').move(s, s.players[s.turn], { t: 'roll' }, dice(n)) as SnakesState;
  const s = game('snakes').init(['a', 'b'], c) as SnakesState;
  assert.deepEqual([go(s, 4).pos, go(s, 4).turn, go(s, 6).turn], [[25, 0], 1, 0]);
  assert.deepEqual([go({ ...s, pos: [96, 0] }, 3).pos[0], go({ ...s, pos: [97, 0] }, 5).pos[0], go({ ...s, pos: [97, 0] }, 3).over], [41, 97, true]);
  assert.ok(Object.values(JUMPS).every((to) => !(to in JUMPS)));
  const m = { ...(game('memory').init(['a', 'b'], c) as MemoryState), cards: Array.from({ length: 24 }, (_, i) => i >> 1) };
  assert.ok((game('memory').view(m) as any).cards.every((x: number) => x === -1), 'face down');
  const hit = play('memory', m, 0, 1), miss = play('memory', hit, 2, 4);
  assert.deepEqual([hit.got, hit.turn, miss.turn, (game('memory').view(miss) as any).cards.slice(0, 5)], [[1, 0], 0, 1, [0, 0, 1, -1, 2]]);
  assert.throws(() => play('memory', hit, 0), /face down/);
  const n = { ...game('numbers').init(['a', 'b'], c), secret: 40 } as any;
  const g = play('numbers', n, 50, 30) as any;
  assert.deepEqual([g.lo, g.hi, g.last.way, JSON.stringify(game('numbers').view(g)).includes('secret')], [31, 49, 1, false]);
  assert.throws(() => play('numbers', g, 60), /31 to 49/);
  assert.deepEqual((play('numbers', g, 40) as any).wins, [1, 0]);
});
test('tambola: proper tickets, own ticket only, prizes once', () => {
  for (let i = 0; i < 300; i++) {
    const t = ticket(c.rng), n = t.filter(Boolean);
    assert.ok(n.length === 15 && new Set(n).size === 15 && [0, 9, 18].every((r) => t.slice(r, r + 9).filter(Boolean).length === 5));
    t.forEach((x, k) => { if (x) assert.equal(Math.min(8, Math.floor(x / 10)), k % 9); });
  }
  let s = game('tambola').init(['a', 'b', 'c'], c) as TambolaState;
  assert.deepEqual(game('tambola').hand(s, 'b'), s.tickets[1].map(String));
  assert.ok(!('tickets' in game('tambola').view(s)));
  while (!s.over) s = game('tambola').move(s, s.players[s.turn], { t: 'draw' }, c) as TambolaState;
  assert.ok(s.prizes.five && s.prizes.full && new Set(s.called).size === s.called.length);
  assert.ok(Math.max(...game('tambola').score(s)!) >= 3);
});
test('carrom: coins stay on the board, a straight shot pockets, the striker in a pocket costs a coin', () => {
  const carrom = game('carrom') as Engine<CarromState, object>;
  assert.deepEqual(['w', 'b', 'q'].map((k) => rack().filter((x) => x[2] === k).length), [9, 9, 1]);
  for (let i = 0; i < 60; i++) {
    const r = slide(rack(), 170 + c.rng(660), 850, Math.cos(1 + i / 60), -Math.sin(1 + i / 60), 20 + c.rng(80));
    assert.equal(r.coins.length + r.pocketed.filter((k) => k !== 's').length, 19);
    for (const [x, y] of r.coins) assert.ok(x >= 19 && x <= 981 && y >= 19 && y <= 981);
    for (const [k, a] of r.coins.entries()) for (const b of r.coins.slice(k + 1)) assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 36, 'coins do not lie on each other');
  }
  const s = { ...carrom.init(['a', 'b'], c), turn: 0, coins: [[200, 200, 'w'], [800, 300, 'b'], [500, 700, 'b']] as CarromState['coins'], got: [2, 7] };
  const shot = carrom.move(s, 'a', { t: 'shoot', ...aim(s.coins, 'w', 0) }, c) as CarromState;
  assert.deepEqual([shot.got[0], shot.turn], [3, 0], 'another shot');
  const foul = carrom.move({ ...s, coins: [[500, 100, 'w'], [800, 300, 'b']] }, 'a', { t: 'shoot', x: 170, a: 1343, p: 100 }, c) as CarromState;
  if (foul.last!.in.includes('s')) assert.deepEqual([foul.got[0], foul.turn, foul.coins.filter((x) => x[2] === 'w').length], [1, 1, 2]);
  assert.throws(() => carrom.move({ ...s, coins: [[500, 850, 'w']] }, 'a', { t: 'shoot', x: 510, a: 900, p: 50 }, c), /in the way/);
  // The second player sits on the other side and sees the board turned.
  const other = carrom.move({ ...s, turn: 1, coins: [[800, 800, 'b'], [500, 500, 'w']], got: [2, 7] }, 'b', { t: 'shoot', ...aim([[200, 200, 'b'], [500, 500, 'w']], 'b', 0) }, c) as CarromState;
  assert.equal(other.got[1], 8);
});
