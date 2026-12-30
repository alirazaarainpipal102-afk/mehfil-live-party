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
}
export class IllegalMove extends Error {}
export const must: (c: unknown, m: string) => asserts c = (c, m) => { if (!c) throw new IllegalMove(m); };
export const shuffle = <T>(a: T[], rng: Ctx['rng']) => { for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const copy = <S extends Base>(s: S, p: string) => { must(!s.over, 'The game is over.'); must(s.players[s.turn] === p, 'It is not your turn.'); return structuredClone(s); };
export const playing = (s: Base) => s.players.filter((p) => !s.out.includes(p));
/** The seat `k` players further, without those who left. */
const after = (s: Base, k = 1, dir = 1) => {
  let i = s.turn;
  for (let n = 0; n < k;) { i = (i + dir + s.players.length) % s.players.length; if (!s.out.includes(s.players[i])) n++; }
  return i;
};
/** Marks a player as gone. The game ends when one player is left. */
const leave = <S extends Base>(s0: S, p: string, next: (s: S) => void): S => {
  const s = structuredClone(s0);
  if (s.over || s.out.includes(p) || !s.players.includes(p)) return s;
  const wasTurn = s.players[s.turn] === p;
  s.out.push(p);
  if (playing(s).length < 2) s.over = true;
  else if (wasTurn) next(s);
  return s;
};

/* Ludo */
export interface LudoState extends Base { colors: number[]; tokens: number[][]; dice: number | null; sixes: number; last: string }
export type LudoMove = { t: 'roll' } | { t: 'token'; i: number };
const START = [0, 13, 26, 39], SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
/** -1 yard, 0 to 50 shared track, 51 to 55 own column, 56 home. */
export const HOME = 56;
export const ludoCell = (color: number, pos: number) => (pos >= 0 && pos <= 50 ? (START[color] + pos) % 52 : null);
export const ludoOptions = (s: LudoState) => s.dice === null ? [] : s.tokens[s.turn].flatMap((p, i) => (p === -1 ? s.dice === 6 : p < HOME && p + s.dice! <= HOME) ? [i] : []);
const ludoPass = (s: LudoState) => { s.turn = after(s); s.sixes = 0; s.dice = null; };
/** Quick: two tokens each, one of them already on the track. */
const ludo = (quick: boolean): Engine<LudoState, LudoMove> => ({
  min: 2, max: 4,
  init: (players) => ({ players, out: [], over: false, colors: players.length === 2 ? [0, 2] : players.map((_, i) => i), tokens: players.map(() => (quick ? [0, -1] : [-1, -1, -1, -1])), turn: 0, dice: null, sixes: 0, last: '' }),
  move(s0, p, m, { rng }) {
    const s = copy(s0, p);
    if (m.t === 'roll') {
      must(s.dice === null, 'Move a token first.');
      const d = rng(6) + 1;
      s.dice = d; s.last = `${p}:${d}`;
      s.sixes = d === 6 ? s.sixes + 1 : 0;
      if (s.sixes === 3) ludoPass(s); // three sixes in a row lose the turn
      else if (!ludoOptions(s).length) { if (d === 6) s.dice = null; else ludoPass(s); }
      return s;
    }
    must(m.t === 'token' && s.dice !== null, 'Roll the dice first.');
    must(ludoOptions(s).includes(m.i), 'That token cannot move.');
    const mine = s.tokens[s.turn], d = s.dice;
    mine[m.i] = mine[m.i] === -1 ? 0 : mine[m.i] + d;
    let again = d === 6 || mine[m.i] === HOME;
    const cell = ludoCell(s.colors[s.turn], mine[m.i]);
    if (cell !== null && !SAFE.has(cell)) s.tokens.forEach((ts, q) => {
      if (q === s.turn) return;
      const hits = ts.flatMap((pos, i) => (ludoCell(s.colors[q], pos) === cell ? [i] : []));
      if (hits.length === 1) { ts[hits[0]] = -1; again = true; } // two tokens together are safe
    });
    if (mine.every((x) => x === HOME)) { s.over = true; s.dice = null; } else if (again) s.dice = null; else ludoPass(s);
    return s;
  },
  view: ({ players, colors, tokens, dice, turn, last }) => ({ players, colors, tokens: Object.fromEntries(tokens.map((t, i) => [i, t])), dice, turn, last }),
  hand: () => null,
  auto: (s) => (s.dice === null ? { t: 'roll' } : { t: 'token', i: ludoOptions(s)[0] }),
  drop: (s, p) => leave(s, p, ludoPass),
  score: (s) => s.tokens.map((ts) => ts.reduce((n, x) => n + x + 1, 0)),
});

/* Domino */
type Tile = [number, number];
export interface DominoState extends Base { hands: Tile[][]; stock: Tile[]; line: Tile[]; passes: number }
export type DominoMove = { t: 'play'; i: number; end?: 'l' | 'r' } | { t: 'draw' } | { t: 'pass' };
const fits = (s: DominoState, [a, b]: Tile) => !s.line.length || [s.line[0][0], s.line.at(-1)![1]].some((e) => e === a || e === b);
const tiles = (h: Tile[]) => h.map((t) => t.join('-'));
const domino: Engine<DominoState, DominoMove> = {
  min: 2, max: 4,
  init(players, { rng }) {
    const all: Tile[] = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b]);
    shuffle(all, rng);
    return { players, out: [], over: false, hands: players.map(() => all.splice(0, 7)), stock: all, line: [], passes: 0, turn: 0 };
  },
  move(s0, p, m) {
    const s = copy(s0, p), hand = s.hands[s.turn], can = hand.some((t) => fits(s, t));
    if (m.t === 'draw') { must(!can, 'You can play a tile.'); must(s.stock.length, 'No tiles left. Pass.'); hand.push(s.stock.pop()!); return s; }
    if (m.t === 'pass') {
      must(!can && !s.stock.length, 'You cannot pass now.');
      if (++s.passes >= playing(s).length) s.over = true; else s.turn = after(s);
      return s;
    }
    const tile = m.t === 'play' ? hand[m.i] : undefined; must(tile, 'Tile not found.');
    const [a, b] = tile;
    if (!s.line.length) s.line.push([a, b]);
    else if (m.end === 'l') { const e = s.line[0][0]; must(a === e || b === e, 'That tile does not match.'); s.line.unshift(b === e ? [a, b] : [b, a]); }
    else { const e = s.line.at(-1)![1]; must(a === e || b === e, 'That tile does not match.'); s.line.push(a === e ? [a, b] : [b, a]); }
    hand.splice(m.i, 1); s.passes = 0;
    if (!hand.length) s.over = true; else s.turn = after(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, line: tiles(s.line), stock: s.stock.length, counts: s.hands.map((h) => h.length) }),
  hand: (s, p) => tiles(s.hands[s.players.indexOf(p)] ?? []),
  auto(s) {
    const h = s.hands[s.turn], i = h.findIndex((t) => fits(s, t));
    if (i < 0) return s.stock.length ? { t: 'draw' } : { t: 'pass' };
    return { t: 'play', i, end: !s.line.length || h[i].includes(s.line[0][0]) ? 'l' : 'r' };
  },
  drop: (s, p) => leave(s, p, (x) => { x.turn = after(x); }),
  score: (s) => s.hands.map((h) => -h.reduce((n, [a, b]) => n + a + b, 0)),
};

/* Rang Cards, our own colour-matching game */
export interface CardsState extends Base { hands: string[][]; deck: string[]; pile: string[]; color: string; dir: 1 | -1; drew: boolean }
export type CardsMove = { t: 'play'; i: number; color?: string } | { t: 'draw' } | { t: 'pass' };
const COLORS = ['r', 'g', 'b', 'y'];
const buildDeck = () => [...COLORS.flatMap((c) => [`${c}0`, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D'].flatMap((v) => [c + v, c + v])]), ...Array<string>(4).fill('wW'), ...Array<string>(4).fill('wF')];
const playable = (s: CardsState, c: string) => c[0] === 'w' || c[0] === s.color || c[1] === s.pile.at(-1)![1];
const cards: Engine<CardsState, CardsMove> = {
  min: 2, max: 4,
  init(players, { rng }) {
    const deck = shuffle(buildDeck(), rng), hands = players.map(() => deck.splice(0, 7));
    const [first] = deck.splice(deck.findIndex((c) => /[0-9]/.test(c[1])), 1);
    return { players, out: [], over: false, hands, deck, pile: [first], color: first[0], dir: 1, drew: false, turn: 0 };
  },
  move(s0, p, m, { rng }) {
    const s = copy(s0, p), step = (k = 1) => { s.turn = after(s, k, s.dir); s.drew = false; };
    const draw = (who: number, k: number) => {
      while (k-- > 0) {
        if (!s.deck.length) { const top = s.pile.pop()!; s.deck = shuffle(s.pile, rng); s.pile = [top]; }
        if (!s.deck.length) return;
        s.hands[who].push(s.deck.pop()!);
      }
    };
    if (m.t === 'draw') { must(!s.drew, 'You already drew a card.'); draw(s.turn, 1); s.drew = true; return s; }
    if (m.t === 'pass') { must(s.drew, 'Draw a card first.'); step(); return s; }
    const hand = s.hands[s.turn], card = m.t === 'play' ? hand[m.i] : undefined;
    must(card, 'Card not found.'); must(playable(s, card), 'That card does not match.');
    if (card[0] === 'w') must(m.color && COLORS.includes(m.color), 'Choose a colour.');
    hand.splice(m.i, 1); s.pile.push(card); s.color = card[0] === 'w' ? m.color! : card[0];
    if (!hand.length) { s.over = true; return s; }
    const v = card[1], next = after(s, 1, s.dir);
    if (v === 'S') step(2);
    else if (v === 'R') { s.dir = s.dir === 1 ? -1 : 1; step(playing(s).length === 2 ? 2 : 1); }
    else if (v === 'D') { draw(next, 2); step(2); }
    else if (v === 'F') { draw(next, 4); step(2); }
    else step();
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, top: s.pile.at(-1), color: s.color, dir: s.dir, drew: s.drew, deck: s.deck.length, counts: s.hands.map((h) => h.length) }),
  hand: (s, p) => s.hands[s.players.indexOf(p)] ?? [],
  auto(s) {
    const h = s.hands[s.turn], i = h.findIndex((c) => playable(s, c));
    if (i >= 0) return { t: 'play', i, color: h.find((c) => c[0] !== 'w')?.[0] ?? 'r' };
    return s.drew ? { t: 'pass' } : { t: 'draw' };
  },
  drop: (s0, p) => leave(s0, p, (s) => { s.turn = after(s, 1, s.dir); s.drew = false; }),
  score: (s) => s.hands.map((h) => -h.length),
};

/* Truth & Dare: talk, no winner. The app holds the 20 questions and 20 dares in both languages. */
export const PROMPTS = 20, TRUTH_ROUNDS = 30;
export interface TruthState extends Base { kind: 'truth' | 'dare' | null; prompt: number; rounds: number }
export type TruthMove = { t: 'choose'; kind: 'truth' | 'dare' } | { t: 'done' };
const truth: Engine<TruthState, TruthMove> = {
  min: 2, max: 12,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: rng(players.length), kind: null, prompt: 0, rounds: 0 }),
  move(s0, p, m, { rng }) {
    const s = copy(s0, p);
    if (m.t === 'choose') { must(!s.kind, 'Finish this one first.'); must(m.kind, 'Choose truth or dare.'); s.kind = m.kind; s.prompt = rng(PROMPTS); return s; }
    must(m.t === 'done' && s.kind, 'Choose truth or dare.');
    s.kind = null;
    if (++s.rounds >= TRUTH_ROUNDS) s.over = true;
    else s.turn = after(s, 1 + rng(playing(s).length - 1)); // never the same player twice in a row
    return s;
  },
  view: ({ players, turn, kind, prompt, rounds }) => ({ players, turn, kind, prompt, rounds }),
  hand: () => null,
  auto: (s) => (s.kind ? { t: 'done' } : { t: 'choose', kind: 'truth' }),
  drop: (s0, p) => leave(s0, p, (s) => { s.kind = null; s.turn = after(s); }),
  score: () => null,
};

/** Games where players take turns, by game and mode. */
export const TURN_GAMES: Record<string, Engine<Base, unknown>> = Object.fromEntries(Object.entries({
  'ludo:classic': ludo(false), 'ludo:quick': ludo(true), 'mini:cards': cards, 'mini:domino': domino, 'mini:truth': truth,
}).map(([k, e]) => [k, e as unknown as Engine<Base, unknown>]));
