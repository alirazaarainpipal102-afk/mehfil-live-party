import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linePays, LINES, lineWins, REEL, ROUND_GAMES, spin, WHEEL, type RoundGame } from '../src/games/chance.js';
import { IllegalMove, TURN_GAMES, type Ctx, type PattiState } from '../src/games/engines.js';
import { deck52, rate } from '../src/games/patti.js';

/** Repeatable and evenly spread (mulberry32). */
const seeded = (seed: number): Ctx => ({ now: 0, rng: (n) => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n); } });

test('teen patti hands: the order of all hands, and the known numbers of each', () => {
  const up = ['5s 3h 2d', 'As Kh Jd', '2s 2h 3d', 'As Ah Kd', '5s 3s 2s', 'As Ks Js', '4s 3h 2d', 'Ks Qh Jd', 'As 2h 3d', 'As Kh Qd', '4s 3s 2s', 'As 2s 3s', 'As Ks Qs', '2s 2h 2d', 'As Ah Ad'].map((h) => rate(h.split(' ')).value);
  assert.deepEqual([...up].sort((a, b) => a - b), up);
  assert.equal(new Set(up).size, up.length);
  assert.equal(rate(['Ks', '2h', 'Kd']).value, rate(['2c', 'Kh', 'Kc']).value, 'suits never decide');
  const seen: Record<string, number> = {}, d = deck52();
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) { const { name } = rate([d[a], d[b], d[c]]); seen[name] = (seen[name] ?? 0) + 1; }
  assert.deepEqual(seen, { trail: 52, pure: 48, sequence: 720, color: 1096, pair: 3744, high: 16440 });
});

test('games of chance: the published chances add up, and no place gives back more than it takes', () => {
  for (const [name, g] of Object.entries(ROUND_GAMES) as [string, RoundGame][]) {
    // Places that can win together with another one are left out of the sum.
    const single = g.spots.filter((s) => !['sweet', 'savoury', 'odd', 'even'].includes(s.id));
    assert.ok(Math.abs(single.reduce((n, s) => n + s.chance, 0) - 1) < 1e-9, name);
    for (const s of g.spots) { const back = (s.chance * s.pay) / 100; assert.ok(back > 0.93 && back < 1, `${name} ${s.id}: ${back}`); }
    // The draw really follows them.
    const { rng } = seeded(7), n = 60_000, won: Record<string, number> = {};
    for (let i = 0; i < n; i++) for (const w of g.draw(rng).win) won[w] = (won[w] ?? 0) + 1;
    for (const s of g.spots) assert.ok(Math.abs((won[s.id] ?? 0) / n - s.chance) < 5 * Math.sqrt((s.chance * (1 - s.chance)) / n) + 1e-4, `${name} ${s.id}: ${(won[s.id] ?? 0) / n} instead of ${s.chance}`);
  }
  const back = linePays.reduce((n, p) => n + (p.chance * p.pay) / 100, 0);
  assert.ok(back > 0.93 && back < 1, `line: ${back}`);
});

test('lucky wheel and dice: the picture always fits the winner', () => {
  const { rng } = seeded(11), wheel: RoundGame = ROUND_GAMES.lucky_wheel, dice: RoundGame = ROUND_GAMES.dice;
  for (let i = 0; i < 2000; i++) {
    const w = wheel.draw(rng), d = dice.draw(rng), { dice: f, total } = d.show as { dice: number[]; total: number };
    assert.deepEqual(w.win, [WHEEL[(w.show as { slot: number }).slot]]);
    assert.ok(f.length === 3 && f.every((x) => x >= 1 && x <= 6) && total === sum(f));
    assert.deepEqual(d.win, new Set(f).size === 1 ? ['triple'] : [total < 11 ? 'small' : 'big', total % 2 ? 'odd' : 'even']);
  }
});

test('sher ya baaz, andar bahar, saat and the races: the picture always fits the winner', () => {
  const { rng } = seeded(12), g = ROUND_GAMES as Record<string, RoundGame>, v = (c: string) => '23456789TJQKA'.indexOf(c[0]);
  for (let i = 0; i < 2000; i++) {
    const s = g.sher_baaz.draw(rng), { cards } = s.show as { cards: string[] }, d = Math.sign(v(cards[0]) - v(cards[1]));
    assert.deepEqual(s.win, [d > 0 ? 'sher' : d < 0 ? 'baaz' : 'barabar']);
    const a = g.andar_bahar.draw(rng), ab = a.show as { joker: string; cards: string[] };
    assert.equal(new Set([ab.joker, ...ab.cards]).size, ab.cards.length + 1);
    assert.equal(ab.cards.findIndex((c) => c[0] === ab.joker[0]), ab.cards.length - 1);
    assert.deepEqual(a.win, [ab.cards.length % 2 ? 'andar' : 'bahar']);
    const n = g.saat.draw(rng), total = sum((n.show as { dice: number[] }).dice);
    assert.deepEqual(n.win, [total < 7 ? 'neeche' : total > 7 ? 'upar' : 'saat']);
    for (const [key, letter, count] of [['gaari', 'c', 6], ['ghora', 'h', 8]] as const) {
      const r = g[key].draw(rng), { order } = r.show as { order: number[] };
      assert.deepEqual([...order].sort((x, y) => x - y), Array.from({ length: count }, (_, x) => x));
      assert.deepEqual(r.win, [`${letter}${order[0] + 1}`]);
    }
  }
});

test('greedy dawat line: three of the same on a chosen line win', () => {
  const grid = ['mango', 'chai', 'samosa', 'chai', 'mango', 'jalebi', 'samosa', 'samosa', 'mango'];
  assert.deepEqual(lineWins(grid, 3), []);
  assert.deepEqual(lineWins(grid, 4), [{ line: 3, dish: 'mango', times: 55 }]);
  assert.equal(lineWins(Array(9).fill('biryani'), 5).length, 5);
  assert.equal(new Set(LINES.map(String)).size, 5);
  const g = spin(seeded(3).rng);
  assert.ok(g.length === 9 && g.every((d) => REEL.some((r) => r[0] === d)));
});

const patti = TURN_GAMES['teenpatti:simple'], sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const deal = (n: number, more: Partial<PattiState> = {}) => {
  const s = patti.init(['a', 'b', 'c', 'd', 'e'].slice(0, n), seeded(5)) as PattiState;
  return { ...s, turn: 0, ...more };
};
const go = (s: PattiState, p: string, m: object) => patti.move(s, p, m, seeded(9)) as PattiState;
const cards = [['As', 'Ah', 'Ad'], ['Ks', 'Qh', '2d'], ['9s', '9h', '2c']];

test('teen patti pro: blind and seen stakes, raising, packing', () => {
  let s = deal(3, { hands: cards });
  assert.deepEqual([s.pot, s.stacks, s.stake], [30, [990, 990, 990], 10]);
  assert.equal(patti.hand(s, 'a'), null, 'a blind player does not get the cards');
  assert.ok(!JSON.stringify(patti.view(s)).includes('Ah'));
  s = go(s, 'a', { t: 'see' });
  assert.deepEqual([patti.hand(s, 'a'), patti.hand(s, 'b'), s.turn], [cards[0], null, 0]);
  assert.throws(() => go(s, 'a', { t: 'show' }), /two players/);
  s = go(s, 'a', { t: 'chaal', raise: true }); // seen: 2 x 10, doubled
  assert.deepEqual([s.stacks[0], s.stake, s.turn], [950, 20, 1]);
  assert.throws(() => go(s, 'a', { t: 'pack' }), IllegalMove);
  s = go(s, 'b', { t: 'chaal', raise: false });
  assert.equal(s.stacks[1], 970);
  s = go(s, 'c', { t: 'pack' });
  assert.deepEqual([s.turn, (patti.view(s) as any).canShow], [0, true]);
  s = go(s, 'a', { t: 'show' });
  assert.deepEqual([s.last!.winners, s.last!.pot, s.last!.why, s.last!.names, s.last!.cards[2]], [[0], 130, 'show', ['trail', 'high', null], null]);
  assert.equal(s.hand, 2);
  assert.equal(sum(s.stacks) + s.pot, 3000);
});

test('teen patti: a side show is for the one before, private, and the weaker hand packs', () => {
  let s = deal(3, { hands: cards });
  assert.throws(() => go(s, 'a', { t: 'side' }), /not possible/, 'both must have seen their cards');
  s = { ...s, seen: [true, false, true] };
  assert.equal((patti.view(s) as any).side, 2);
  s = go(s, 'a', { t: 'side' });
  assert.deepEqual([s.turn, s.ask, s.stacks[0], s.pot], [2, { from: 0, to: 2 }, 970, 50]);
  assert.throws(() => go(s, 'c', { t: 'chaal', raise: false }), /Answer the side show/);
  assert.deepEqual(patti.auto(s), { t: 'decline' });
  const no = go(s, 'c', { t: 'decline' });
  assert.deepEqual([no.turn, no.packed, no.peek], [1, [false, false, false], null]);
  const yes = go(s, 'c', { t: 'accept' });
  assert.deepEqual([yes.turn, yes.packed], [1, [false, false, true]]);
  assert.deepEqual((patti.secret!(yes, 'c') as any).cards, cards[0]);
  assert.equal(patti.secret!(yes, 'b'), null);
  assert.ok(!JSON.stringify(patti.view(yes)).includes('Ah'), 'the others see only who packed');
  const gone = patti.drop(s, 'c', seeded(1)) as PattiState;
  assert.deepEqual([gone.turn, gone.ask], [1, null]);
  assert.throws(() => go(deal(2, { seen: [true, true] }), 'a', { t: 'side' }), /not possible/);
  assert.throws(() => go(deal(2), 'a', { t: 'accept' }), /Nobody asked/);
});

test('teen patti pro: a tie at the show goes against who asked, the last one standing wins, a small stack is the limit', () => {
  const tie = go(deal(2, { hands: [['As', 'Kh', '9d'], ['Ah', 'Ks', '9c']] }), 'a', { t: 'show' });
  assert.deepEqual(tie.last!.winners, [1]);
  const alone = go(deal(2), 'a', { t: 'pack' });
  assert.deepEqual([alone.last!.winners, alone.last!.why, alone.last!.cards], [[1], 'packed', [null, null]], 'nobody has to show');
  const poor = deal(2, { hands: [['As', 'Ah', 'Ad'], ['Ks', 'Qh', '2d']], stacks: [15, 1965], paid: [10, 10], limit: 25, pot: 20 });
  assert.throws(() => go(poor, 'a', { t: 'chaal', raise: true }), /raise any further/);
  const seen = go(go(poor, 'a', { t: 'see' }), 'a', { t: 'chaal', raise: false });
  assert.deepEqual([seen.last!.why, seen.last!.pot, seen.last!.winners], ['limit', 35, [0]]);
  assert.ok(seen.stacks.every((x) => x >= 0));
});

test('teen patti pro: whatever people do, no play point appears or is lost, and it ends', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const c = seeded(seed), n = 2 + (seed % 4), names = ['a', 'b', 'c', 'd', 'e'].slice(0, n);
    let s = patti.init(names, c) as PattiState, steps = 0;
    while (!s.over) {
      assert.ok(++steps < 3000, `seed ${seed} does not end`);
      const p = s.players[s.turn], v = patti.view(s) as any, r = c.rng(20);
      assert.ok(!s.out.includes(p) && !s.packed[s.turn], `seed ${seed}: the turn of somebody who is not in the hand`);
      if (r === 0) s = patti.drop(s, names[c.rng(n)], c) as PattiState;
      else if (s.ask) s = patti.move(s, p, { t: r % 2 ? 'accept' : 'decline' }, c) as PattiState;
      else if (v.side !== null && r > 15) s = patti.move(s, p, { t: 'side' }, c) as PattiState;
      else if (r < 4 && !s.seen[s.turn]) s = patti.move(s, p, { t: 'see' }, c) as PattiState;
      else if (r < 6) s = patti.move(s, p, { t: 'pack' }, c) as PattiState;
      else if (r < 9 && v.canShow) s = patti.move(s, p, { t: 'show' }, c) as PattiState;
      else s = patti.move(s, p, { t: 'chaal', raise: r > 12 && v.raise !== null }, c) as PattiState;
      assert.equal(sum(s.stacks) + s.pot, n * 1000, `seed ${seed}`);
      assert.ok(s.stacks.every((x) => x >= 0), `seed ${seed}: below zero`);
    }
    assert.equal(s.pot, 0);
  }
});
