/** Pure, deterministic game rules. No Firebase here, so every rule can be unit tested. */
export type Rng = (n: number) => number; // integer in [0, n)
export interface Base { players: string[]; turn: number; winner: string | null; draw?: boolean }
export interface Engine<S extends Base, V = unknown> {
  min: number; max: number;
  init(players: string[], rng: Rng): S;
  move(s: S, player: string, m: V, rng: Rng): S;
  view(s: S): object;
  hand(s: S, player: string): object | null;
  auto(s: S): V;
}
export class IllegalMove extends Error {}
const must: (c: unknown, m: string) => asserts c = (c, m) => { if (!c) throw new IllegalMove(m); };
const shuffle = <T>(a: T[], rng: Rng) => { for (let i = a.length - 1; i > 0; i--) { const j = rng(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const myTurn = (s: Base, p: string) => { must(!s.winner && !s.draw, 'The game is over.'); must(s.players[s.turn] === p, 'It is not your turn.'); };

/* ---------------------------------- Ludo ---------------------------------- */
export interface LudoState extends Base { colors: number[]; tokens: number[][]; dice: number | null; sixes: number; last: string }
export type LudoMove = { t: 'roll' } | { t: 'token'; i: number };
const START = [0, 13, 26, 39], SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_DONE = 56;
export const ludoCell = (color: number, pos: number) => (pos >= 0 && pos <= 50 ? (START[color] + pos) % 52 : null);
export const ludoOptions = (s: LudoState) => s.dice === null ? [] : s.tokens[s.turn].flatMap((p, i) => (p === -1 ? s.dice === 6 : p < LUDO_DONE && p + s.dice! <= LUDO_DONE) ? [i] : []);
export const ludo: Engine<LudoState, LudoMove> = {
  min: 2, max: 4,
  init: (players) => ({ players, colors: players.length === 2 ? [0, 2] : players.map((_, i) => i), tokens: players.map(() => [-1, -1, -1, -1]), turn: 0, dice: null, sixes: 0, winner: null, last: '' }),
  move(s0, p, m, rng) {
    const s = structuredClone(s0); myTurn(s, p);
    const pass = () => { s.turn = (s.turn + 1) % s.players.length; s.sixes = 0; s.dice = null; };
    if (m.t === 'roll') {
      must(s.dice === null, 'Move a token first.');
      const d = rng(6) + 1;
      s.dice = d; s.last = `${p}:${d}`;
      s.sixes = d === 6 ? s.sixes + 1 : 0;
      if (s.sixes === 3 || !ludoOptions(s).length) { const again = d === 6 && s.sixes < 3; if (again) s.dice = null; else pass(); }
      return s;
    }
    must(s.dice !== null, 'Roll the dice first.');
    must(ludoOptions(s).includes(m.i), 'That token cannot move.');
    const mine = s.tokens[s.turn], color = s.colors[s.turn], d = s.dice;
    mine[m.i] = mine[m.i] === -1 ? 0 : mine[m.i] + d;
    let bonus = d === 6 || mine[m.i] === LUDO_DONE;
    const cell = ludoCell(color, mine[m.i]);
    if (cell !== null && !SAFE.has(cell)) s.tokens.forEach((ts, q) => {
      if (q === s.turn) return;
      const hits = ts.flatMap((pos, i) => ludoCell(s.colors[q], pos) === cell ? [i] : []);
      if (hits.length === 1) { ts[hits[0]] = -1; bonus = true; } // two tokens together form a block and are safe
    });
    if (mine.every((x) => x === LUDO_DONE)) { s.winner = p; s.dice = null; return s; }
    if (bonus) s.dice = null; else pass();
    return s;
  },
  view: ({ players, colors, tokens, dice, turn, last, winner }) => ({ players, colors, tokens: Object.fromEntries(tokens.map((t, i) => [i, t])), dice, turn, last, winner }),
  hand: () => null,
  auto: (s) => (s.dice === null ? { t: 'roll' } : { t: 'token', i: ludoOptions(s)[0] }),
};

/* --------------------------------- Dominoes -------------------------------- */
type Tile = [number, number];
export interface DominoState extends Base { hands: Tile[][]; stock: Tile[]; line: Tile[]; passes: number }
export type DominoMove = { t: 'play'; i: number; end: 'l' | 'r' } | { t: 'draw' } | { t: 'pass' };
const fits = (s: DominoState, [a, b]: Tile) => !s.line.length || [s.line[0][0], s.line.at(-1)![1]].some((e) => e === a || e === b);
const pips = (h: Tile[]) => h.reduce((n, [a, b]) => n + a + b, 0);
export const domino: Engine<DominoState, DominoMove> = {
  min: 2, max: 4,
  init(players, rng) {
    const all: Tile[] = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b]);
    shuffle(all, rng);
    return { players, hands: players.map(() => all.splice(0, 7)), stock: all, line: [], passes: 0, turn: 0, winner: null };
  },
  move(s0, p, m) {
    const s = structuredClone(s0); myTurn(s, p);
    const hand = s.hands[s.turn], can = hand.some((t) => fits(s, t));
    const next = () => { s.turn = (s.turn + 1) % s.players.length; };
    if (m.t === 'draw') { must(!can, 'You can play a tile.'); must(s.stock.length, 'No tiles left. Pass.'); hand.push(s.stock.pop()!); return s; }
    if (m.t === 'pass') {
      must(!can && !s.stock.length, 'You cannot pass now.');
      if (++s.passes >= s.players.length) {
        const score = s.hands.map(pips), low = Math.min(...score);
        if (score.filter((x) => x === low).length > 1) s.draw = true; else s.winner = s.players[score.indexOf(low)];
      } else next();
      return s;
    }
    const tile = hand[m.i]; must(tile, 'Tile not found.');
    const [a, b] = tile;
    if (!s.line.length) s.line.push([a, b]);
    else if (m.end === 'l') { const e = s.line[0][0]; must(a === e || b === e, 'That tile does not match.'); s.line.unshift(b === e ? [a, b] : [b, a]); }
    else { const e = s.line.at(-1)![1]; must(a === e || b === e, 'That tile does not match.'); s.line.push(a === e ? [a, b] : [b, a]); }
    hand.splice(m.i, 1); s.passes = 0;
    if (!hand.length) s.winner = p; else next();
    return s;
  },
  // Firestore has no nested arrays, so tiles travel as "a-b".
  view: (s) => ({ players: s.players, turn: s.turn, winner: s.winner, draw: s.draw ?? false, line: s.line.map((t) => t.join('-')), stock: s.stock.length, counts: s.hands.map((h) => h.length) }),
  hand: (s, p) => ({ items: (s.hands[s.players.indexOf(p)] ?? []).map((t) => t.join('-')) }),
  auto(s) {
    const h = s.hands[s.turn], i = h.findIndex((t) => fits(s, t));
    if (i < 0) return s.stock.length ? { t: 'draw' } : { t: 'pass' };
    const e = s.line[0]?.[0];
    return { t: 'play', i, end: !s.line.length || h[i].includes(e) ? 'l' : 'r' };
  },
};

/* ------------------- Rang Cards: original colour-matching game ------------------- */
export interface CardsState extends Base { hands: string[][]; deck: string[]; pile: string[]; color: string; dir: 1 | -1; drew: boolean }
export type CardsMove = { t: 'play'; i: number; color?: string } | { t: 'draw' } | { t: 'pass' };
export const COLORS = ['r', 'g', 'b', 'y'];
const buildDeck = () => [...COLORS.flatMap((c) => [`${c}0`, ...['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D'].flatMap((v) => [c + v, c + v])]), ...Array(4).fill('wW'), ...Array(4).fill('wF')];
const playable = (s: CardsState, c: string) => c[0] === 'w' || c[0] === s.color || c[1] === s.pile.at(-1)![1];
export const cards: Engine<CardsState, CardsMove> = {
  min: 2, max: 4,
  init(players, rng) {
    const deck = shuffle(buildDeck(), rng);
    const hands = players.map(() => deck.splice(0, 7));
    const k = deck.findIndex((c) => /[0-9]/.test(c[1]));
    const [first] = deck.splice(k, 1);
    return { players, hands, deck, pile: [first], color: first[0], dir: 1, drew: false, turn: 0, winner: null };
  },
  move(s0, p, m, rng) {
    const s = structuredClone(s0); myTurn(s, p);
    const n = s.players.length, step = (k = 1) => { s.turn = (((s.turn + s.dir * k) % n) + n) % n; s.drew = false; };
    const draw = (who: number, k: number) => {
      while (k-- > 0) {
        if (!s.deck.length) { const top = s.pile.pop()!; s.deck = shuffle(s.pile, rng); s.pile = [top]; }
        if (!s.deck.length) return;
        s.hands[who].push(s.deck.pop()!);
      }
    };
    if (m.t === 'draw') { must(!s.drew, 'You already drew a card.'); draw(s.turn, 1); s.drew = true; return s; }
    if (m.t === 'pass') { must(s.drew, 'Draw a card first.'); step(); return s; }
    const hand = s.hands[s.turn], card = hand[m.i];
    must(card, 'Card not found.'); must(playable(s, card), 'That card does not match.');
    if (card[0] === 'w') must(m.color && COLORS.includes(m.color), 'Choose a colour.');
    hand.splice(m.i, 1); s.pile.push(card); s.color = card[0] === 'w' ? m.color! : card[0];
    if (!hand.length) { s.winner = p; return s; }
    const v = card[1], nextP = (((s.turn + s.dir) % n) + n) % n;
    if (v === 'S') step(2);
    else if (v === 'R') { s.dir = s.dir === 1 ? -1 : 1; step(n === 2 ? 2 : 1); }
    else if (v === 'D') { draw(nextP, 2); step(2); }
    else if (v === 'F') { draw(nextP, 4); step(2); }
    else step();
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, winner: s.winner, top: s.pile.at(-1), color: s.color, dir: s.dir, drew: s.drew, deck: s.deck.length, counts: s.hands.map((h) => h.length) }),
  hand: (s, p) => ({ items: s.hands[s.players.indexOf(p)] ?? [] }),
  auto(s) {
    const h = s.hands[s.turn], i = h.findIndex((c) => playable(s, c));
    if (i >= 0) return { t: 'play', i, color: h.find((c) => c[0] !== 'w')?.[0] ?? 'r' };
    return s.drew ? { t: 'pass' } : { t: 'draw' };
  },
};

/* ------------------------------- Truth & Dare ------------------------------ */
export const PROMPTS = 20;
export interface TruthState extends Base { kind: 'truth' | 'dare' | null; prompt: number; rounds: number }
export type TruthMove = { t: 'choose'; kind: 'truth' | 'dare' } | { t: 'done' };
export const truth: Engine<TruthState, TruthMove> = {
  min: 2, max: 12,
  init: (players, rng) => ({ players, turn: rng(players.length), winner: null, kind: null, prompt: 0, rounds: 0 }),
  move(s0, p, m, rng) {
    const s = structuredClone(s0); myTurn(s, p);
    if (m.t === 'choose') { must(!s.kind, 'Finish this one first.'); s.kind = m.kind; s.prompt = rng(PROMPTS); return s; }
    must(s.kind, 'Choose truth or dare.');
    s.kind = null; s.rounds++;
    s.turn = (s.turn + 1 + rng(s.players.length - 1)) % s.players.length; // never the same player twice in a row
    return s;
  },
  view: (s) => ({ ...s }), hand: () => null,
  auto: (s) => (s.kind ? { t: 'done' } : { t: 'choose', kind: 'truth' }),
};

export const engines = { ludo, domino, cards, truth };
export type GameKind = keyof typeof engines;
