/** Picks one entry; the chance of each is weight / sum of all weights. [rng] gives a whole number from 0 up to, not including, n. */
export const choose = <T extends { weight: number }>(list: T[], rng: (n: number) => number) => {
  let n = rng(list.reduce((sum, r) => sum + r.weight, 0));
  return list.find((r) => (n -= r.weight) < 0)!;
};
