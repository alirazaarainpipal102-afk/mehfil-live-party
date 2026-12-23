import { describe, expect, it } from 'vitest';
import { cards, domino, engines, IllegalMove, ludo, LUDO_DONE, ludoCell, ludoOptions, truth, type Base, type Engine } from '../../src/games/engines.js';
import { bps, coinsToPaisa, defaults, diamondsToPaisa, hasBlocked, levelFor, maxSeats, settingsSchema, vipFor } from '../../src/settings.js';

const seeded = (seed: number) => (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
const fixed = (...v: number[]) => () => v.shift()!;

describe('money maths', () => {
  it('uses the requested rate: 2,000,000 coins = 1 USD = 280 PKR', () => {
    expect(coinsToPaisa(2_000_000, defaults)).toBe(28_000);
    expect(diamondsToPaisa(2_000_000, defaults)).toBe(28_000);
  });
  it('rounds down and stays exact for very large amounts', () => {
    expect(diamondsToPaisa(1, defaults)).toBe(0);
    expect(diamondsToPaisa(999_999_999_999, defaults)).toBe(13_999_999_999);
    expect(bps(9_007_199_254_740_991, 5000)).toBe(4_503_599_627_370_495);
  });
  it('defaults are valid and real money is off', () => {
    expect(settingsSchema.parse(defaults)).toEqual(defaults);
    expect(defaults.payments.mode).toBe('disabled');
    expect(defaults.withdrawals.enabled || defaults.coinTradingEnabled || defaults.payments.legalApproved).toBe(false);
  });
  it('levels and seat unlocks', () => {
    expect([levelFor(0), levelFor(99), levelFor(100), levelFor(400), levelFor(1e12)]).toEqual([1, 1, 2, 3, 100]);
    expect([1, 3, 5, 8, 10].map(maxSeats)).toEqual([12, 15, 20, 25, 30]);
    expect([vipFor(0), vipFor(2e6), vipFor(1e10)]).toEqual([0, 1, 8]);
    expect(hasBlocked({ blockedWords: ['spamword'] }, 'a SpamWord b')).toBe(true);
  });
});

describe('every engine', () => {
  for (const [name, raw] of Object.entries(engines)) for (const n of [2, 3, 4]) it(`${name} with ${n} players always makes progress`, () => {
    const e = raw as unknown as Engine<Base>;
    for (let seed = 1; seed <= 15; seed++) {
      const rng = seeded(seed);
      let s = e.init(['a', 'b', 'c', 'd'].slice(0, n), rng), i = 0;
      while (!s.winner && !s.draw && i++ < (name === 'truth' ? 50 : 8000)) {
        const wrong = s.players[(s.turn + 1) % n];
        if (i < 5) expect(() => e.move(s, wrong, e.auto(s), rng)).toThrow(IllegalMove);
        s = e.move(s, s.players[s.turn], e.auto(s), rng);
        expect(JSON.stringify(e.view(s))).not.toContain('"hands"');
      }
      if (name !== 'truth') expect(!!s.winner || !!s.draw).toBe(true);
    }
  });
});

describe('ludo', () => {
  const base = () => ludo.init(['a', 'b'], seeded(1));
  it('needs a six to leave home', () => {
    let s = ludo.move(base(), 'a', { t: 'roll' }, fixed(2));
    expect(s.turn).toBe(1);
    s = ludo.move(base(), 'a', { t: 'roll' }, fixed(5));
    expect(ludoOptions(s)).toEqual([0, 1, 2, 3]);
    s = ludo.move(s, 'a', { t: 'token', i: 0 }, fixed());
    expect([s.tokens[0][0], s.turn]).toEqual([0, 0]);
  });
  it('captures a single token, not a block or a safe square', () => {
    const s = base(); s.tokens[0][0] = 1; s.tokens[1][0] = 29; // colour 2 at 29 -> cell 3
    expect(ludoCell(2, 29)).toBe(3);
    s.dice = 2;
    const hit = ludo.move(s, 'a', { t: 'token', i: 0 }, fixed());
    expect([hit.tokens[1][0], hit.turn]).toEqual([-1, 0]);
    s.tokens[1][1] = 29;
    expect(ludo.move(s, 'a', { t: 'token', i: 0 }, fixed()).tokens[1]).toEqual([29, 29, -1, -1]);
  });
  it('needs an exact roll to finish and ends on four', () => {
    const s = base(); s.tokens[0] = [LUDO_DONE, LUDO_DONE, LUDO_DONE, 54]; s.dice = 3;
    expect(ludoOptions(s)).toEqual([]);
    s.dice = 2;
    expect(ludo.move(s, 'a', { t: 'token', i: 3 }, fixed()).winner).toBe('a');
  });
  it('three sixes lose the turn', () => { const s = base(); s.sixes = 2; expect(ludo.move(s, 'a', { t: 'roll' }, fixed(5)).turn).toBe(1); });
});

describe('dominoes and cards', () => {
  it('conserves all tiles / cards and hides hands', () => {
    const d = domino.init(['a', 'b'], seeded(3));
    expect(d.hands.flat().length + d.stock.length).toBe(28);
    const c = cards.init(['a', 'b', 'c'], seeded(3));
    expect(c.hands.flat().length + c.deck.length + c.pile.length).toBe(108);
    expect(cards.hand(c, 'zzz')).toEqual({ items: [] });
  });
  it('rejects mismatches and illegal passes', () => {
    const d = domino.init(['a', 'b'], seeded(3)); d.line = [[6, 6]]; d.hands[0] = [[1, 2], [6, 1]];
    expect(() => domino.move(d, 'a', { t: 'play', i: 0, end: 'l' }, fixed())).toThrow('does not match');
    expect(() => domino.move(d, 'a', { t: 'draw' }, fixed())).toThrow('can play');
    expect(domino.move(d, 'a', { t: 'play', i: 1, end: 'l' }, fixed()).line[0]).toEqual([1, 6]);
  });
  it('blocked domino goes to the lowest hand', () => {
    const d = domino.init(['a', 'b'], seeded(3)); Object.assign(d, { line: [[6, 6]], stock: [], hands: [[[1, 2]], [[5, 5]]], passes: 1 });
    expect(domino.move(d, 'a', { t: 'pass' }, fixed()).winner).toBe('a');
  });
  it('wild needs a colour; draw-two skips the next player', () => {
    const c = cards.init(['a', 'b', 'c'], seeded(3)); c.hands[0] = ['wW', 'rD', 'r1']; c.color = 'r';
    expect(() => cards.move(c, 'a', { t: 'play', i: 0 }, seeded(1))).toThrow('colour');
    const n = cards.move(c, 'a', { t: 'play', i: 1 }, seeded(1));
    expect([n.turn, n.hands[1].length]).toEqual([2, 9]);
  });
  it('truth or dare never repeats a player', () => {
    let s = truth.init(['a', 'b', 'c'], seeded(1));
    for (let i = 0; i < 30; i++) { const t = s.turn; s = truth.move(truth.move(s, s.players[t], { t: 'choose', kind: 'dare' }, seeded(i)), s.players[t], { t: 'done' }, seeded(i)); expect(s.turn).not.toBe(t); }
  });
});
