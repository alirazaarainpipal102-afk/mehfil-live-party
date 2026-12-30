import { deck52, rate, type HandName } from './patti.js';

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

/* Teen Patti: three cards each, up to ten hands, with play points that every player brings to the table */
export const PATTI_HANDS = 10;
interface Shown { hand: number; winners: number[]; pot: number; why: 'show' | 'limit' | 'packed'; cards: (string[] | null)[]; names: (HandName | null)[] }
export interface PattiState extends Base {
  boot: number; stacks: number[]; hands: string[][]; seen: boolean[]; packed: boolean[]; paid: number[];
  /** What a blind player pays now; a player who has seen the cards pays double. */
  stake: number; pot: number;
  /** Nobody can put more than this into one hand: the smallest stack at its start. So nobody ever has to pay what they do not have. */
  limit: number; hand: number; dealer: number; last: Shown | null; did: string;
  /** A side show that waits for an answer. */
  ask: { from: number; to: number } | null;
  /** The cards of the last side show of this hand, for these two only. */
  peek: { a: number; b: number; lost: number } | null;
}
export type PattiMove = { t: 'see' | 'pack' | 'show' | 'side' | 'accept' | 'decline' } | { t: 'chaal'; raise: boolean };
const inHand = (s: PattiState) => s.players.flatMap((_, i) => (s.packed[i] ? [] : [i]));
const pattiCost = (s: PattiState, raise = false) => s.stake * (s.seen[s.turn] ? 2 : 1) * (raise ? 2 : 1);
const pattiRoom = (s: PattiState) => s.limit - s.paid[s.turn];
const pattiNext = (s: PattiState, from: number) => { let i = from; do i = (i + 1) % s.players.length; while (s.packed[i]); return i; };
const pattiBefore = (s: PattiState, from: number) => { let i = from; do i = (i + s.players.length - 1) % s.players.length; while (s.packed[i]); return i; };
/** Whom the player can ask for a side show: the one before, when both have seen their cards and at least three are in the hand. */
const sideWith = (s: PattiState) => { const to = pattiBefore(s, s.turn); return inHand(s).length > 2 && s.seen[s.turn] && s.seen[to] && pattiCost(s) < pattiRoom(s) ? to : null; };
const pattiPay = (s: PattiState, i: number, n: number) => { s.stacks[i] -= n; s.paid[i] += n; s.pot += n; };
function pattiDeal(s: PattiState, rng: Ctx['rng']) {
  const able = s.players.map((p, i) => !s.out.includes(p) && s.stacks[i] >= s.boot);
  if (able.filter(Boolean).length < 2 || s.hand >= PATTI_HANDS) { s.over = true; return; }
  const pack = shuffle(deck52(), rng);
  s.hand++; s.pot = 0; s.ask = null; s.peek = null; s.stake = s.boot;
  s.packed = able.map((x) => !x); s.seen = able.map(() => false); s.paid = able.map(() => 0);
  s.hands = able.map((x) => (x ? pack.splice(0, 3) : []));
  s.limit = Math.min(...inHand(s).map((i) => s.stacks[i]));
  for (const i of inHand(s)) pattiPay(s, i, s.boot);
  s.dealer = pattiNext(s, s.dealer); s.turn = pattiNext(s, s.dealer);
}
function pattiEnd(s: PattiState, winners: number[], why: Shown['why'], rng: Ctx['rng']) {
  const open = why !== 'packed', left = inHand(s), share = Math.floor(s.pot / winners.length);
  s.last = { hand: s.hand, winners, pot: s.pot, why, cards: s.hands.map((h, i) => (open && left.includes(i) ? h : null)), names: s.hands.map((h, i) => (open && left.includes(i) ? rate(h).name : null)) };
  winners.forEach((i, n) => { s.stacks[i] += share + (n ? 0 : s.pot - share * winners.length); });
  s.pot = 0;
  pattiDeal(s, rng);
}
const best = (s: PattiState, among: number[]) => { const v = among.map((i) => rate(s.hands[i]).value), top = Math.max(...v); return among.filter((_, k) => v[k] === top); };
const patti = (buyIn: number, boot: number): Engine<PattiState, PattiMove> => ({
  min: 2, max: 5, buyIn, boot,
  init(players, { rng }) {
    const none = players.map(() => 0);
    const s: PattiState = { players, out: [], over: false, turn: 0, boot, stacks: players.map(() => buyIn), hands: [], seen: [], packed: players.map(() => false), paid: none, stake: boot, pot: 0, limit: 0, hand: 0, dealer: rng(players.length), last: null, did: '', ask: null, peek: null };
    pattiDeal(s, rng);
    return s;
  },
  move(s0, p, m, { rng }) {
    const s = copy(s0, p), me = s.turn, live = inHand(s);
    s.did = `${p}:${m.t === 'chaal' && m.raise ? 'raise' : m.t}`;
    if (s.ask) {
      must(m.t === 'accept' || m.t === 'decline', 'Answer the side show first.');
      const { from, to } = s.ask;
      s.ask = null;
      if (m.t === 'accept') {
        // With equal cards the one who asked packs.
        const lost = rate(s.hands[from]).value > rate(s.hands[to]).value ? to : from;
        s.packed[lost] = true; s.peek = { a: from, b: to, lost };
      }
      s.turn = pattiNext(s, from);
      return s;
    }
    must(m.t !== 'accept' && m.t !== 'decline', 'Nobody asked for a side show.');
    if (m.t === 'side') {
      const to = sideWith(s);
      must(to !== null, 'A side show is not possible now.');
      pattiPay(s, me, pattiCost(s)); s.ask = { from: me, to }; s.turn = to;
      return s;
    }
    if (m.t === 'see') { must(!s.seen[me], 'You have already seen your cards.'); s.seen[me] = true; return s; }
    if (m.t === 'pack') {
      s.packed[me] = true;
      const left = inHand(s);
      if (left.length === 1) pattiEnd(s, left, 'packed', rng); else s.turn = pattiNext(s, me);
      return s;
    }
    must(m.t === 'chaal' || m.t === 'show', 'Choose what to do.');
    if (m.t === 'show') must(live.length === 2, 'A show needs exactly two players.');
    const raise = m.t === 'chaal' && m.raise, cost = pattiCost(s, raise), room = pattiRoom(s);
    if (raise) must(cost <= room, 'You cannot raise any further.');
    pattiPay(s, me, Math.min(cost, room));
    if (m.t === 'show') {
      const top = best(s, live);
      // With equal cards the one who asked for the show loses.
      pattiEnd(s, top.length > 1 ? top.filter((i) => i !== me) : top, 'show', rng);
    } else if (cost >= room) pattiEnd(s, best(s, live), 'limit', rng); // the most one can put in: all cards on the table
    else { if (raise) s.stake *= 2; s.turn = pattiNext(s, me); }
    return s;
  },
  view: (s) => ({
    players: s.players, turn: s.turn, boot: s.boot, stacks: s.stacks, seen: s.seen, packed: s.packed, paid: s.paid, stake: s.stake, pot: s.pot, hand: s.hand, hands: PATTI_HANDS, dealer: s.dealer, last: s.last, did: s.did,
    ask: s.ask, side: !s.over && !s.ask ? sideWith(s) : null,
    cost: s.over ? 0 : Math.min(pattiCost(s), pattiRoom(s)), raise: !s.over && pattiCost(s, true) <= pattiRoom(s) ? pattiCost(s, true) : null, canShow: !s.over && !s.ask && inHand(s).length === 2,
  }),
  /** A blind player's own cards are not sent either. */
  hand(s, p) { const i = s.players.indexOf(p); return s.seen[i] && !s.over ? s.hands[i] : null; },
  secret(s, p) {
    const i = s.players.indexOf(p), k = s.peek;
    if (!k || s.over || (i !== k.a && i !== k.b)) return null;
    const other = i === k.a ? k.b : k.a;
    return { seat: other, cards: s.hands[other], name: rate(s.hands[other]).name, lost: k.lost };
  },
  auto: (s) => ({ t: s.ask ? 'decline' : 'pack' }),
  drop(s0, p, { rng }) {
    const s = structuredClone(s0), i = s.players.indexOf(p);
    if (s.over || i < 0 || s.out.includes(p)) return s;
    s.out.push(p);
    if (!s.packed[i]) {
      s.packed[i] = true;
      const left = inHand(s);
      const ask = s.ask;
      if (left.length === 1) pattiEnd(s, left, 'packed', rng);
      else if (ask && (ask.from === i || ask.to === i)) { s.ask = null; s.turn = pattiNext(s, ask.from); }
      else if (s.turn === i) s.turn = pattiNext(s, i);
    }
    return s;
  },
  score: (s) => s.stacks,
});

/** Games where players take turns, by game and mode. */
export const TURN_GAMES: Record<string, Engine<Base, unknown>> = Object.fromEntries(Object.entries({
  'ludo:classic': ludo(false), 'ludo:quick': ludo(true), 'mini:cards': cards, 'mini:domino': domino, 'mini:truth': truth, 'teenpatti:simple': patti(1000, 10), 'teenpatti:pro': patti(5000, 50), 'teenpatti:plus': patti(20_000, 200),
}).map(([k, e]) => [k, e as unknown as Engine<Base, unknown>]));
