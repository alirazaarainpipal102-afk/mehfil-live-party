/** Three-card hands for Teen Patti. No database, no hidden randomness. A card is rank and suit: "As", "Td", "7h". */
const RANKS = '23456789TJQKA', SUITS = 'shdc';
export const deck52 = () => [...RANKS].flatMap((r) => [...SUITS].map((s) => r + s));
export const rankOf = (card: string) => RANKS.indexOf(card[0]) + 2;
export const HANDS = ['high', 'pair', 'color', 'sequence', 'pure', 'trail'] as const;
export type HandName = (typeof HANDS)[number];

/** Trail, pure sequence, sequence, colour, pair, high card. A-K-Q is the best sequence, then A-2-3, then K-Q-J. A higher `value` wins. */
export function rate(cards: string[]): { name: HandName; value: number } {
  const v = cards.map((c) => rankOf(c)).sort((a, b) => b - a), [a, b, c] = v;
  const flush = cards.every((x) => x[1] === cards[0][1]), low = a === 14 && b === 3 && c === 2, run = low || (a === b + 1 && b === c + 1);
  const name: HandName = a === b && b === c ? 'trail' : run ? (flush ? 'pure' : 'sequence') : flush ? 'color' : a === b || b === c ? 'pair' : 'high';
  // A-2-3 stands between A-K-Q (14) and K-Q-J (13).
  const order = run ? [low ? 13.5 : a, 0, 0] : name === 'pair' ? [b, a === b ? c : a, 0] : v;
  return { name, value: HANDS.indexOf(name) * 1e6 + order[0] * 1e4 + order[1] * 100 + order[2] };
}
