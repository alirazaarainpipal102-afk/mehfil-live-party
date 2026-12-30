/** The carrom board without rules: discs that slide, meet and fall into pockets. The app has the same steps in `carrom.dart` to show a shot. */
export type Coin = [x: number, y: number, kind: 'w' | 'b' | 'q'];
export const BOARD = 1000, COIN = 20, STRIKER = 28, LINE = 150;
const MASS = 2.2, STEP = 1 / 240, DRAG = 900, FASTEST = 2600, POCKET = 26, MOUTH = 40, WALL = 0.75, BOUNCE = 0.94;
const inPocket = (x: number, y: number) => Math.hypot(Math.min(x, BOARD - x) - POCKET, Math.min(y, BOARD - y) - POCKET) < MOUTH;

/** The striker starts at (x, y) in the direction (dx, dy) with a strength of 1 to 100. */
export function slide(coins: Coin[], x: number, y: number, dx: number, dy: number, power: number) {
  const v = (FASTEST * power) / 100;
  const discs = [{ x, y, vx: dx * v, vy: dy * v, r: STRIKER, m: MASS, kind: 's' as string, in: true }, ...coins.map(([cx, cy, kind]) => ({ x: cx, y: cy, vx: 0, vy: 0, r: COIN, m: 1, kind: kind as string, in: true }))];
  const pocketed: string[] = [];
  for (let step = 0; step < 1500 && discs.some((d) => d.in && (d.vx || d.vy)); step++) {
    for (const d of discs) {
      if (!d.in || (!d.vx && !d.vy)) continue;
      d.x += d.vx * STEP; d.y += d.vy * STEP;
      if (inPocket(d.x, d.y)) { d.in = false; pocketed.push(d.kind); continue; }
      if (d.x < d.r) { d.x = d.r; d.vx = -d.vx * WALL; } else if (d.x > BOARD - d.r) { d.x = BOARD - d.r; d.vx = -d.vx * WALL; }
      if (d.y < d.r) { d.y = d.r; d.vy = -d.vy * WALL; } else if (d.y > BOARD - d.r) { d.y = BOARD - d.r; d.vy = -d.vy * WALL; }
      const speed = Math.sqrt(d.vx * d.vx + d.vy * d.vy), slower = speed - DRAG * STEP;
      if (slower <= 0) { d.vx = 0; d.vy = 0; } else { d.vx *= slower / speed; d.vy *= slower / speed; }
    }
    for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) {
      const a = discs[i], b = discs[j];
      if (!a.in || !b.in) continue;
      const nx = b.x - a.x, ny = b.y - a.y, d2 = nx * nx + ny * ny, reach = a.r + b.r;
      if (d2 >= reach * reach || d2 === 0) continue;
      const d = Math.sqrt(d2), ux = nx / d, uy = ny / d, all = a.m + b.m, over = reach - d;
      a.x -= (ux * over * b.m) / all; a.y -= (uy * over * b.m) / all; b.x += (ux * over * a.m) / all; b.y += (uy * over * a.m) / all;
      const meet = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      if (meet <= 0) continue;
      const push = ((1 + BOUNCE) * meet) / all;
      a.vx -= push * b.m * ux; a.vy -= push * b.m * uy; b.vx += push * a.m * ux; b.vy += push * a.m * uy;
    }
  }
  return { coins: discs.slice(1).filter((d) => d.in).map((d) => [Math.round(d.x), Math.round(d.y), d.kind] as Coin), pocketed };
}

/** The queen in the middle, two rings around it. */
export const rack = (): Coin[] => {
  const at = (i: number, r: number, turn: number, k: 'w' | 'b'): Coin => [Math.round(500 + r * Math.cos(((i * 60 + turn) * Math.PI) / 180)), Math.round(500 + r * Math.sin(((i * 60 + turn) * Math.PI) / 180)), k];
  const six = [0, 1, 2, 3, 4, 5];
  return [[500, 500, 'q'], ...six.map((i) => at(i, 42, 0, i % 2 ? 'b' : 'w')), ...six.map((i) => at(i, 84, 0, 'w')), ...six.map((i) => at(i, 73, 30, 'b'))];
};
/** The free place nearest to the middle, for a coin that comes back. */
export function backTo(coins: Coin[]): [number, number] {
  for (let r = 0; r < 400; r += 10) for (let k = 0; k < 12; k++) {
    const x = Math.round(500 + r * Math.cos((k * Math.PI) / 6)), y = Math.round(500 + r * Math.sin((k * Math.PI) / 6));
    if (coins.every((c) => Math.hypot(c[0] - x, c[1] - y) >= 2 * COIN)) return [x, y];
  }
  return [500, 500];
}
/** Turns the board so that every player sits at the bottom. */
export const mine = (coins: Coin[], seat: number): Coin[] => (seat ? coins.map(([x, y, k]) => [BOARD - x, BOARD - y, k]) : coins);
/** A sensible shot: the own coin that needs the smallest turn towards a pocket. */
export function aim(coins: Coin[], kind: string, shots: number) {
  // Coins between two points stand in the way.
  const blocked = (ax: number, ay: number, bx: number, by: number, reach: number, not: Coin) => { const l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l; return coins.filter((c) => { const t = (c[0] - ax) * ux + (c[1] - ay) * uy; return c !== not && t > 0 && t < l && Math.abs((c[0] - ax) * uy - (c[1] - ay) * ux) < reach; }).length; };
  let best = { value: -9, x: 500, a: 900, p: 60 };
  for (const coin of coins) {
    const [cx, cy, k] = coin;
    if (k !== kind) continue;
    for (const [px, py] of [[POCKET, POCKET], [BOARD - POCKET, POCKET], [POCKET, BOARD - POCKET], [BOARD - POCKET, BOARD - POCKET]]) {
      const far = Math.hypot(px - cx, py - cy) || 1, gx = cx - ((px - cx) / far) * (COIN + STRIKER), gy = cy - ((py - cy) / far) * (COIN + STRIKER);
      for (let x = 170; x <= 830; x += 60) {
        const dx = gx - x, dy = BOARD - LINE - gy, d = Math.hypot(dx, dy);
        if (dy < 40 || !free(coins, x)) continue;
        const straight = (dx / d) * ((px - cx) / far) + (-dy / d) * ((py - cy) / far), value = straight - far / 4000 + ((shots * 7 + x) % 11) / 200 - (straight > 0.3 ? 0.6 * (blocked(x, BOARD - LINE, gx, gy, COIN + STRIKER, coin) + blocked(cx, cy, px, py, 2 * COIN, coin)) : 0);
        if (straight > 0.3 && value > best.value) best = { value, x, a: Math.round((Math.atan2(dy, dx) * 1800) / Math.PI), p: Math.min(100, Math.round(28 + (d + far / straight) / 28)) };
      }
    }
  }
  if (best.value < -8) { const x = [500, 260, 740, 380, 620, 170, 830].find((n) => free(coins, n)) ?? 500; best = { value: 0, x, a: 700 + ((shots * 137) % 400), p: 80 }; }
  return { x: best.x, a: Math.min(1750, Math.max(50, best.a)), p: best.p };
}
/** Whether the striker can be put on the line there. */
export const free = (coins: Coin[], x: number) => coins.every((c) => Math.hypot(c[0] - x, c[1] - (BOARD - LINE)) >= COIN + STRIKER);
