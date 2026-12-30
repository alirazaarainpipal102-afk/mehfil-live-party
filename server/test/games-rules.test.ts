import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choose } from '../src/games/blind-box.js';
import { HOME, IllegalMove, ludoOptions, playing, TURN_GAMES, type Base, type CardsState, type Ctx, type DominoState, type LudoState } from '../src/games/engines.js';
import { advance, answer, dropQuiz, mix, plain, quizEnds, quizView, REVEAL_MS, startQuiz } from '../src/games/quiz.js';

/** Gives these numbers, one after another. */
const say = (...n: number[]): Ctx => ({ now: 0, rng: () => { if (!n.length) throw new Error('no number left'); return n.shift()!; } });
/** Repeatable randomness. */
const seeded = (seed: number): Ctx => ({ now: 0, rng: (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); } });
const ludo = TURN_GAMES['ludo:classic'], die = (n: number) => say(n - 1);
const at = (tokens: number[][], more: Partial<LudoState> = {}): LudoState => ({ ...(ludo.init(tokens.map((_, i) => 'abcd'[i]), say()) as LudoState), tokens, ...more });
const roll = (s: Base, p: string, n: number) => ludo.move(s, p, { t: 'roll' }, die(n)) as LudoState;
const token = (s: Base, p: string, i: number) => ludo.move(s, p, { t: 'token', i }, say()) as LudoState;

test('ludo: a six opens the yard, other numbers pass, three sixes lose the turn', () => {
  let s = roll(at([[-1, -1, -1, -1], [-1, -1, -1, -1]]), 'a', 3);
  assert.deepEqual([s.turn, s.dice, s.last], [1, null, 'a:3']);
  assert.throws(() => roll(s, 'a', 6), IllegalMove);
  s = roll(s, 'b', 6);
  assert.deepEqual([s.turn, s.dice, ludoOptions(s)], [1, 6, [0, 1, 2, 3]]);
  assert.throws(() => roll(s, 'b', 6), /Move a token first/);
  s = token(s, 'b', 2);
  assert.deepEqual([s.tokens[1], s.turn, s.dice], [[-1, -1, 0, -1], 1, null]);
  s = token(roll(s, 'b', 6), 'b', 2);
  s = roll(s, 'b', 6);
  assert.deepEqual([s.turn, s.dice, s.sixes, s.tokens[1][2]], [0, null, 0, 6]);
});
test('ludo: hitting sends home and gives another turn; stars and pairs are safe', () => {
  // Two players sit opposite: b starts 26 squares after a.
  const hit = token(roll(at([[28, -1, -1, -1], [4, -1, -1, -1]]), 'a', 2), 'a', 0);
  assert.deepEqual([hit.tokens[1][0], hit.turn], [-1, 0]);
  const star = token(roll(at([[24, -1, -1, -1], [0, -1, -1, -1]]), 'a', 2), 'a', 0);
  assert.deepEqual([star.tokens[1][0], star.turn], [0, 1]);
  const pair = token(roll(at([[28, -1, -1, -1], [4, 4, -1, -1]]), 'a', 2), 'a', 0);
  assert.deepEqual([pair.tokens[1], pair.turn], [[4, 4, -1, -1], 1]);
});
test('ludo: home needs the exact number, and the last token wins', () => {
  assert.equal(roll(at([[54, HOME, HOME, HOME], [3, 3, 3, 3]]), 'a', 3).turn, 1, 'three is too many');
  const s = token(roll(at([[54, HOME, HOME, HOME], [3, 3, 3, 3]]), 'a', 2), 'a', 0);
  assert.equal(s.over, true);
  assert.deepEqual(ludo.score(s), [4 * (HOME + 1), 16]);
  assert.deepEqual((TURN_GAMES['ludo:quick'].init(['a', 'b'], say()) as LudoState).tokens, [[0, -1], [0, -1]]);
});
test('cards: colours, wild cards, turning round and drawing', () => {
  const e = TURN_GAMES['mini:cards'], base = (hands: string[][], o: Partial<CardsState> = {}): CardsState => ({ players: ['a', 'b', 'c'].slice(0, hands.length), out: [], over: false, turn: 0, hands, deck: ['r1', 'r2', 'r3', 'r4', 'r5'], pile: ['r7'], color: 'r', dir: 1, drew: false, ...o });
  const play = (s: CardsState, p: string, m: object) => e.move(s, p, m, seeded(1)) as CardsState;
  assert.throws(() => play(base([['g1', 'g2'], ['r1']]), 'a', { t: 'play', i: 0 }), /does not match/);
  assert.throws(() => play(base([['wW', 'g2'], ['r1']]), 'a', { t: 'play', i: 0 }), /Choose a colour/);
  const wild = play(base([['wF', 'g2'], ['r1'], ['b1']]), 'a', { t: 'play', i: 0, color: 'b' });
  assert.deepEqual([wild.color, wild.hands[1].length, wild.turn], ['b', 5, 2]);
  assert.equal(play(base([['rR', 'g2'], ['r1'], ['b1']]), 'a', { t: 'play', i: 0 }).turn, 2);
  assert.equal(play(base([['rR', 'g2'], ['r1']]), 'a', { t: 'play', i: 0 }).turn, 0, 'with two players it is a skip');
  assert.equal(play(base([['rS', 'g2'], ['r1'], ['b1']], { out: ['c'] }), 'a', { t: 'play', i: 0 }).turn, 0, 'a skip does not count who left');
  const drew = play(base([['g1'], ['r1']]), 'a', { t: 'draw' });
  assert.throws(() => play(drew, 'a', { t: 'draw' }), /already drew/);
  assert.equal(play(drew, 'a', { t: 'pass' }).turn, 1);
  assert.equal(play(base([['g7'], ['r1']]), 'a', { t: 'play', i: 0 }).over, true);
});
test('domino: a tile must fit, and a blocked game goes to the lowest hand', () => {
  const e = TURN_GAMES['mini:domino'], s: DominoState = { players: ['a', 'b'], out: [], over: false, turn: 0, hands: [[[3, 1], [6, 6]], [[5, 5]]], stock: [], line: [[1, 2]], passes: 0 };
  assert.throws(() => e.move(s, 'a', { t: 'play', i: 1, end: 'l' }, say()), /does not match/);
  assert.throws(() => e.move(s, 'a', { t: 'pass' }, say()), /cannot pass/);
  let n = e.move(s, 'a', { t: 'play', i: 0, end: 'l' }, say()) as DominoState;
  assert.deepEqual([n.line, n.turn], [[[3, 1], [1, 2]], 1]);
  n = e.move(n, 'b', { t: 'pass' }, say()) as DominoState;
  n = e.move(n, 'a', { t: 'pass' }, say()) as DominoState;
  assert.deepEqual([n.over, e.score(n)], [true, [-12, -10]]);
  assert.ok(!JSON.stringify(e.view(s)).includes('6-6'), 'nobody sees the tiles of others');
});
test('every turn game always comes to an end when the server plays for everybody, also when people leave', () => {
  for (const [key, e] of Object.entries(TURN_GAMES)) for (let seed = 1; seed <= 60; seed++) {
    const c = seeded(seed * 7919), players = ['a', 'b', 'c', 'd'].slice(0, Math.min(e.max, 2 + (seed % 3)));
    let s = e.init(players, c), n = 0;
    for (; !s.over; n++) {
      assert.ok(n < 20_000, `${key} ${seed} does not end`);
      assert.ok(!s.out.includes(s.players[s.turn]), `${key} ${seed}: it is the turn of somebody who left`);
      if (seed % 4 === 0 && n === 15) s = e.drop(s, players[seed % players.length], c);
      else s = e.move(s, s.players[s.turn], e.auto(s), c);
    }
    if (s.out.length === 0 && key.startsWith('ludo')) assert.equal((s as LudoState).tokens.filter((t) => t.every((x) => x === HOME)).length, 1);
    assert.ok(playing(s).length >= 1);
  }
});

const rules = { seconds: 10, perCorrect: 100, speedBonus: 50 }, bank = [{ id: '1', question: 'Capital?', choices: ['Islamabad', 'Lahore'], answer: 'Islamabad' }, { id: '2', question: 'Two?', choices: ['1', '2'], answer: '2' }];
test('trivia: quick answers give more, late ones nothing, and the answer stays hidden', () => {
  let s = startQuiz(['a', 'b'], bank, rules, seeded(3));
  const time = (now: number) => ({ ...seeded(1), now });
  s = answer(s, 'a', { t: 'answer', index: 0, answer: 'Islamabad' }, time(2000));
  assert.deepEqual(s.scores, [140, 0]);
  const seen = JSON.stringify(quizView(s, 'b'));
  assert.ok(!seen.includes('"answer":"') && seen.includes('"answered":["a"]') && seen.includes('"right":[]'));
  assert.deepEqual([quizView(s, 'a').mine!.right, quizView(s, 'a').mine!.points], [null, null], 'not even the player knows yet');
  assert.throws(() => answer(s, 'a', { t: 'answer', index: 0, answer: 'Lahore' }, time(2500)), /already answered/);
  assert.throws(() => answer(s, 'b', { t: 'answer', index: 0, answer: 'Quetta' }, time(2500)), IllegalMove);
  assert.throws(() => answer(s, 'b', { t: 'answer', index: 0, answer: 'Lahore' }, time(10_000)), /Time is up/);
  assert.throws(() => answer(s, 'b', { t: 'answer', index: 1, answer: '2' }, time(2500)), /Time is up/);
  s = answer(s, 'b', { t: 'answer', index: 0, answer: 'Lahore' }, time(3000));
  assert.deepEqual([s.phase, quizEnds(s), quizView(s, 'b').answer], ['reveal', 3000 + REVEAL_MS, 'Islamabad'], 'all have answered');
  s = advance(s, time(7000));
  assert.deepEqual([s.index, s.phase, quizView(s, 'a').mine], [1, 'question', null]);
  s = dropQuiz(s, 'b', time(7500));
  s = answer(s, 'a', { t: 'answer', index: 1, answer: '2' }, time(8000));
  assert.equal(s.phase, 'reveal', 'nobody waits for a player who left');
  assert.equal(advance(s, time(12_000)).over, true);
});
test('words: letters are mixed, every keyboard counts, wrong words can be tried again', () => {
  for (let i = 1; i < 200; i++) assert.notEqual(mix('MANGO', seeded(i).rng).join(''), 'mango');
  assert.deepEqual(mix('aab', (n) => n - 1).sort(), ['a', 'a', 'b']);
  assert.equal(plain('كتابِ'), plain('کتاب'));
  assert.equal(plain('شاعرى'), plain('شاعری'));
  let s = startQuiz(['a'], [{ id: '1', question: 'King of fruits', choices: [], answer: 'MANGO' }], rules, seeded(5));
  assert.ok(!JSON.stringify(quizView(s, 'a')).toLowerCase().includes('mango'));
  for (let i = 0; i < 3; i++) s = answer(s, 'a', { t: 'answer', index: 0, answer: 'melon' }, { ...seeded(1), now: 100 });
  assert.deepEqual([s.phase, quizView(s, 'a').mine!.triesLeft, quizView(s, 'a').mine!.right], ['question', 7, false]);
  s = answer(s, 'a', { t: 'answer', index: 0, answer: ' Mango ' }, { ...seeded(1), now: 5000 });
  assert.deepEqual([s.phase, s.scores], ['reveal', [125]]);
});
test('the box gives each result as often as it says', () => {
  const list = [{ id: 'a', weight: 1 }, { id: 'b', weight: 9 }, { id: 'c', weight: 90 }], n: Record<string, number> = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 100; i++) n[choose(list, () => i).id]++;
  assert.deepEqual(n, { a: 1, b: 9, c: 90 });
});
