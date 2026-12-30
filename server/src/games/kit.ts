/** Pure game rules: no database, no clock, no hidden randomness, so every rule can be tested alone. */
export interface Ctx { /** A fair whole number in [0, n). */ rng: (n: number) => number; now: number }
export interface Base { players: string[]; /** Players who left or were removed. */ out: string[]; turn: number; over: boolean }
export interface Engine<S extends Base, M> {
  min: number; max: number;
  init(players: string[], ctx: Ctx): S;
  /** Throws IllegalMove and leaves the state as it was. */
  move(s: S, player: string, m: M, ctx: Ctx): S;
  /** What everybody at the table may see. */
  view(s: S): object;
  /** What only this player may see. */
  hand(s: S, player: string): string[] | null;
  /** The move made for a player whose time is over. */
  auto(s: S): M;
  drop(s: S, player: string, ctx: Ctx): S;
  /** How well each seat did; higher is better. Null: this game has no winner. */
  score(s: S): number[] | null;
  /** Something more that only this player may see. */
  secret?(s: S, player: string): object | null;
  /** Play points each player brings to the table. What a player still holds is the score. */
  buyIn?: number;
  /** What everybody pays into the pot at the start of a hand. */
  boot?: number;
}
export class IllegalMove extends Error {}
export const must: (c: unknown, m: string) => asserts c = (c, m) => { if (!c) throw new IllegalMove(m); };
export const shuffle = <T>(a: T[], rng: Ctx['rng']) => { for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const copy = <S extends Base>(s: S, p: string) => { must(!s.over, 'The game is over.'); must(s.players[s.turn] === p, 'It is not your turn.'); return structuredClone(s); };
export const playing = (s: Base) => s.players.filter((p) => !s.out.includes(p));
/** The seat `k` players further, without those who left. */
export const after = (s: Base, k = 1, dir = 1) => {
  let i = s.turn;
  for (let n = 0; n < k;) { i = (i + dir + s.players.length) % s.players.length; if (!s.out.includes(s.players[i])) n++; }
  return i;
};
/** Marks a player as gone. The game ends when one player is left. */
export const leave = <S extends Base>(s0: S, p: string, next: (s: S) => void): S => {
  const s = structuredClone(s0);
  if (s.over || s.out.includes(p) || !s.players.includes(p)) return s;
  const wasTurn = s.players[s.turn] === p;
  s.out.push(p);
  if (playing(s).length < 2) s.over = true;
  else if (wasTurn) next(s);
  return s;
};
