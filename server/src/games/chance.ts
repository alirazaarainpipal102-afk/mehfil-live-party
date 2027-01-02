import { deck52, rankOf, rate } from './patti.js';

/** Games of chance for play points: who wins, and what it pays. No database. Every chance here is published to the players. */
type Rng = (n: number) => number;
/** `pay`: hundredths of the stake that a winner gets back, the stake included. 500 is five times. */
export interface Spot { id: string; pay: number; chance: number }
export interface Drawn { win: string[]; show: object }
export interface RoundGame { spots: Spot[]; draw(rng: Rng): Drawn }

/** The dishes are laid out in the order of the wheel. A rarer dish pays more. */
function dawat(dishes: [string, number, number, string?][]): RoundGame {
  const total = dishes.reduce((n, d) => n + d[2], 0), groups = [...new Set(dishes.flatMap((d) => d[3] ?? []))];
  return {
    spots: [...dishes.map(([id, times, weight]) => ({ id, pay: times * 100, chance: weight / total })), ...groups.map((id) => ({ id, pay: 190, chance: dishes.reduce((n, d) => n + (d[3] === id ? d[2] : 0), 0) / total }))],
    draw(rng) {
      let n = rng(total);
      const [dish, , , group] = dishes.find((d) => (n -= d[2]) < 0)!;
      return { win: group ? [dish, group] : [dish], show: { dish } };
    },
  };
}

/** A race. The likelier a runner is to win, the less it pays. The others follow by the same strength. */
function race(letter: string, runners: [number, number][]): RoundGame {
  const total = runners.reduce((n, r) => n + r[1], 0);
  return {
    spots: runners.map(([times, weight], i) => ({ id: `${letter}${i + 1}`, pay: times * 100, chance: weight / total })),
    draw(rng) {
      const left = runners.map((_, i) => i), order: number[] = [];
      while (left.length) {
        let n = rng(left.reduce((a, i) => a + runners[i][1], 0));
        order.push(...left.splice(left.findIndex((i) => (n -= runners[i][1]) < 0), 1));
      }
      return { win: [`${letter}${order[0] + 1}`], show: { order } };
    },
  };
}
/** Andar gets the first card, so it wins a little more often: the sum over every odd card that can be the first match. */
const ANDAR = Array.from({ length: 25 }, (_, i) => 2 * i + 1).reduce((n, k) => n + ((51 - k) * (50 - k)) / 2 / 20825, 0);

/** The Lucky Wheel has 21 equal places. The app draws the same wheel, so a colour's chance can be counted on it. */
export const WHEEL = ['gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'blue'];

export const ROUND_GAMES = {
  lucky_wheel: {
    spots: [['red', 2], ['blue', 4], ['green', 5], ['gold', 10]].map(([id, times]) => ({ id: id as string, pay: (times as number) * 100, chance: WHEEL.filter((w) => w === id).length / WHEEL.length })),
    draw(rng: Rng) {
      const slot = rng(WHEEL.length);
      return { win: [WHEEL[slot]], show: { slot } };
    },
  },
  /** Three dice. Three of the same beat every other place. */
  dice: {
    spots: [...['small', 'big', 'odd', 'even'].map((id) => ({ id, pay: 195, chance: 105 / 216 })), { id: 'triple', pay: 3400, chance: 6 / 216 }],
    draw(rng: Rng) {
      const dice = [0, 1, 2].map(() => rng(6) + 1), total = dice[0] + dice[1] + dice[2];
      return { win: dice.every((d) => d === dice[0]) ? ['triple'] : [total <= 10 ? 'small' : 'big', total % 2 ? 'odd' : 'even'], show: { dice, total } };
    },
  },
  /** Three hands from one pack. Play points go on the hand that will be the best. */
  teen_haath: {
    spots: ['a', 'b', 'c'].map((id) => ({ id, pay: 290, chance: 1 / 3 })),
    draw(rng: Rng) {
      for (;;) {
        const pack = deck52(), hands = [0, 1, 2].map(() => [0, 1, 2].map(() => pack.splice(rng(pack.length), 1)[0])), rates = hands.map(rate), best = Math.max(...rates.map((r) => r.value));
        // Two equally good best hands: the cards are dealt again.
        if (rates.filter((r) => r.value === best).length > 1) continue;
        return { win: ['abc'[rates.findIndex((r) => r.value === best)]], show: { hands, names: rates.map((r) => r.name) } };
      }
    },
  },
  dawat: dawat([['samosa', 5, 90], ['karahi', 15, 30], ['jalebi', 5, 90], ['kebab', 10, 45], ['chai', 5, 90], ['biryani', 25, 18], ['gulab', 5, 90], ['mango', 45, 10]]),
  dawat_pro: dawat([
    ['jalebi', 8, 75, 'sweet'], ['samosa', 8, 75, 'savoury'], ['karahi', 30, 20, 'savoury'], ['gulab', 8, 75, 'sweet'], ['kebab', 10, 60, 'savoury'], ['mango', 20, 30, 'sweet'],
    ['pakora', 8, 75, 'savoury'], ['barfi', 8, 75, 'sweet'], ['biryani', 50, 12, 'savoury'], ['naan', 10, 60, 'savoury'], ['kheer', 10, 60, 'sweet'], ['sajji', 100, 6, 'savoury'],
  ]),
  /** One card each; the higher rank wins. */
  sher_baaz: {
    spots: [{ id: 'sher', pay: 200, chance: 24 / 51 }, { id: 'barabar', pay: 1600, chance: 3 / 51 }, { id: 'baaz', pay: 200, chance: 24 / 51 }],
    draw(rng: Rng) {
      const pack = deck52(), cards = [0, 1].map(() => pack.splice(rng(pack.length), 1)[0]), [a, b] = cards.map((c) => rankOf(c));
      return { win: [a > b ? 'sher' : a < b ? 'baaz' : 'barabar'], show: { cards } };
    },
  },
  andar_bahar: {
    spots: [{ id: 'andar', pay: 185, chance: ANDAR }, { id: 'bahar', pay: 196, chance: 1 - ANDAR }],
    draw(rng: Rng) {
      const pack = deck52(), next = () => pack.splice(rng(pack.length), 1)[0], joker = next(), cards: string[] = [];
      do cards.push(next()); while (cards.at(-1)![0] !== joker[0]);
      return { win: [cards.length % 2 ? 'andar' : 'bahar'], show: { joker, cards } };
    },
  },
  saat: {
    spots: [{ id: 'neeche', pay: 230, chance: 15 / 36 }, { id: 'saat', pay: 570, chance: 6 / 36 }, { id: 'upar', pay: 230, chance: 15 / 36 }],
    draw(rng: Rng) {
      const dice = [rng(6) + 1, rng(6) + 1], total = dice[0] + dice[1];
      return { win: [total < 7 ? 'neeche' : total > 7 ? 'upar' : 'saat'], show: { dice } };
    },
  },
  phal: dawat([['banana', 5, 24], ['mango', 15, 8], ['apple', 5, 24], ['grapes', 10, 12], ['orange', 5, 24], ['watermelon', 20, 6], ['guava', 8, 15], ['pomegranate', 10, 12]]),
  gaari: race('c', [[3, 40], [4, 30], [6, 20], [8, 15], [10, 12], [12, 10]]),
  ghora: race('h', [[4, 30], [5, 24], [6, 20], [8, 15], [10, 12], [12, 10], [15, 8], [20, 6]]),
} satisfies Record<string, RoundGame>;
export type RoundKey = keyof typeof ROUND_GAMES;
export const ROUND_KEYS = Object.keys(ROUND_GAMES) as [RoundKey, ...RoundKey[]];

/** Greedy Dawat Line: nine places, up to five lines (three rows, two diagonals). Three of the same dish on a line win. */
export const REEL = [['chai', 6, 8], ['samosa', 5, 12], ['jalebi', 4, 25], ['mango', 3, 55], ['biryani', 2, 170]] as const;
export const LINES = [[3, 4, 5], [0, 1, 2], [6, 7, 8], [0, 4, 8], [6, 4, 2]];
const REEL_SIZE = REEL.reduce((n, r) => n + r[1], 0);
export const linePays = REEL.map(([id, w, times]) => ({ id, pay: times * 100, chance: (w / REEL_SIZE) ** 3 }));
export const spin = (rng: Rng) => Array.from({ length: 9 }, () => { let n = rng(REEL_SIZE); return REEL.find((r) => (n -= r[1]) < 0)![0] as string; });
export const lineWins = (grid: string[], lines: number) => LINES.slice(0, lines).flatMap((at, line) => (at.every((i) => grid[i] === grid[at[0]]) ? [{ line, dish: grid[at[0]], times: REEL.find((r) => r[0] === grid[at[0]])![2] as number }] : []));
