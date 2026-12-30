import { aim, backTo, BOARD, free, LINE, mine, rack, slide, type Coin } from './carrom.js';
import { after, copy, leave, must, shuffle, type Base, type Ctx, type Engine } from './kit.js';

type At = { t: 'at'; i: number; to?: number };
const pass = (s: Base) => { s.turn = after(s); };
/** For two: the winner before the other, or both the same. */
const duel = (winner: number | null) => (winner === null ? [0, 0] : [winner === 0 ? 1 : 0, winner === 1 ? 1 : 0]);

/* Saanp Seerhi: ladders up, snakes down, 100 exactly */
export const JUMPS: Record<number, number> = { 4: 25, 13: 46, 33: 49, 42: 63, 50: 69, 62: 81, 74: 92, 27: 5, 40: 3, 43: 18, 54: 31, 66: 45, 76: 58, 89: 53, 99: 41 };
export interface SnakesState extends Base { pos: number[]; sixes: number; last: { seat: number; dice: number; from: number; step: number; to: number } | null }
const snakes: Engine<SnakesState, { t: 'roll' }> = {
  min: 2, max: 4,
  init: (players) => ({ players, out: [], over: false, turn: 0, pos: players.map(() => 0), sixes: 0, last: null }),
  move(s0, p, m, { rng }) {
    const s = copy(s0, p), me = s.turn, dice = rng(6) + 1, from = s.pos[me];
    must(m.t === 'roll', 'Roll the dice.');
    const step = from + dice > 100 ? from : from + dice, to = JUMPS[step] ?? step;
    s.pos[me] = to; s.last = { seat: me, dice, from, step, to };
    if (to === 100) { s.over = true; return s; }
    // A six rolls again, but not a third time.
    if (dice === 6 && ++s.sixes < 3) return s;
    s.sixes = 0; pass(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, pos: s.pos, last: s.last }),
  hand: () => null, auto: () => ({ t: 'roll' }),
  drop: (s0, p) => leave(s0, p, (s) => { s.sixes = 0; pass(s); }),
  score: (s) => s.pos,
};

/* Tic Tac Toe: first to two rounds */
const ROWS3 = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export interface TicState extends Base { cells: number[]; wins: number[]; round: number; last: { cells: number[]; line: number[]; winner: number | null } | null }
const tictac: Engine<TicState, At> = {
  min: 2, max: 2,
  init: (players) => ({ players, out: [], over: false, turn: 0, cells: Array(9).fill(-1), wins: [0, 0], round: 1, last: null }),
  move(s0, p, m) {
    const s = copy(s0, p), me = s.turn;
    must(m.t === 'at' && s.cells[m.i] === -1, 'Choose an empty place.');
    s.cells[m.i] = me;
    const line = ROWS3.find((r) => r.every((i) => s.cells[i] === me));
    if (!line && s.cells.includes(-1)) { pass(s); return s; }
    if (line) s.wins[me]++;
    s.last = { cells: s.cells, line: line ?? [], winner: line ? me : null };
    if (s.wins[me] === 2 || s.round === 5) { s.over = true; return s; }
    s.cells = Array(9).fill(-1); s.turn = s.round++ % 2;
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, cells: s.cells, wins: s.wins, round: s.round, last: s.last }),
  hand: () => null, auto: (s) => ({ t: 'at', i: [4, 0, 8, 2, 6, 1, 7, 3, 5].find((i) => s.cells[i] === -1)! }),
  drop: (s, p) => leave(s, p, pass), score: (s) => s.wins,
};

/* Chaar Ki Line: seven columns, six rows, four in a row */
export interface FourState extends Base { cells: number[]; line: number[]; winner: number | null; at: number }
const four: Engine<FourState, At> = {
  min: 2, max: 2,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: rng(2), cells: Array(42).fill(-1), line: [], winner: null, at: -1 }),
  move(s0, p, m) {
    const s = copy(s0, p), me = s.turn;
    must(m.t === 'at' && m.i < 7 && s.cells[m.i] === -1, 'This column is full.');
    let y = 5; while (s.cells[y * 7 + m.i] !== -1) y--;
    s.at = y * 7 + m.i; s.cells[s.at] = me;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const line = [s.at];
      for (const d of [1, -1]) for (let k = 1; ; k++) { const x = m.i + dx * d * k, r = y + dy * d * k; if (x < 0 || x > 6 || r < 0 || r > 5 || s.cells[r * 7 + x] !== me) break; line.push(r * 7 + x); }
      if (line.length >= 4) { s.line = line; s.winner = me; s.over = true; return s; }
    }
    if (!s.cells.includes(-1)) s.over = true; else pass(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, cells: s.cells, line: s.line, at: s.at }),
  hand: () => null, auto: (s) => ({ t: 'at', i: [3, 2, 4, 1, 5, 0, 6].find((i) => s.cells[i] === -1)! }),
  drop: (s, p) => leave(s, p, pass), score: (s) => duel(s.winner),
};

/* Pathar Kaghaz Qainchi: first to three. 0 stone, 1 paper, 2 scissors */
export interface RpsState extends Base { picks: number[]; wins: number[]; round: number; last: { picks: number[]; winner: number | null } | null }
const rps: Engine<RpsState, At> = {
  min: 2, max: 2,
  init: (players) => ({ players, out: [], over: false, turn: 0, picks: [], wins: [0, 0], round: 1, last: null }),
  move(s0, p, m) {
    const s = copy(s0, p);
    must(m.t === 'at' && m.i < 3, 'Choose stone, paper or scissors.');
    s.picks.push(m.i);
    if (s.picks.length === 1) { s.turn = 1; return s; }
    const [a, b] = s.picks, winner = a === b ? null : (a - b + 3) % 3 === 1 ? 0 : 1;
    if (winner !== null) s.wins[winner]++;
    s.last = { picks: s.picks, winner }; s.picks = []; s.turn = 0;
    if (Math.max(...s.wins) === 3 || s.round === 12) s.over = true; else s.round++;
    return s;
  },
  // Only whether somebody has chosen, never what.
  view: (s) => ({ players: s.players, turn: s.turn, wins: s.wins, round: s.round, last: s.last, chosen: s.picks.length }),
  hand: () => null, auto: (s) => ({ t: 'at', i: (s.round * 2 + s.turn) % 3 }),
  drop: (s, p) => leave(s, p, pass), score: (s) => s.wins,
};

/* Yaad ke Card: twelve pairs */
export interface MemoryState extends Base { cards: number[]; owner: number[]; up: number[]; got: number[]; flips: number }
const memory: Engine<MemoryState, At> = {
  min: 2, max: 4,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: 0, cards: shuffle(Array.from({ length: 24 }, (_, i) => i >> 1), rng), owner: Array(24).fill(-1), up: [], got: players.map(() => 0), flips: 0 }),
  move(s0, p, m) {
    const s = copy(s0, p);
    if (s.up.length === 2) s.up = []; // the last two are turned back
    must(m.t === 'at' && s.owner[m.i] === -1 && !s.up.includes(m.i), 'Choose a card that is face down.');
    s.up.push(m.i); s.flips++;
    if (s.up.length < 2) return s;
    const [a, b] = s.up;
    if (s.cards[a] === s.cards[b]) { s.owner[a] = s.owner[b] = s.turn; s.got[s.turn]++; s.up = []; } else pass(s);
    if (!s.owner.includes(-1) || s.flips >= 400) s.over = true;
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, cards: s.cards.map((c, i) => (s.owner[i] >= 0 || s.up.includes(i) ? c : -1)), owner: s.owner, up: s.up, got: s.got }),
  hand: () => null,
  auto(s) { const shut = s.owner.flatMap((o, i) => (o === -1 && (s.up.length === 2 || !s.up.includes(i)) ? [i] : [])); return { t: 'at', i: shut[(s.flips * 5 + (s.flips >> 2)) % shut.length] }; },
  drop: (s0, p) => leave(s0, p, (s) => { s.up = []; pass(s); }), score: (s) => s.got,
};

/* Number Pakro: find the hidden number between 1 and 100, five times */
export interface NumbersState extends Base { secret: number; lo: number; hi: number; wins: number[]; round: number; last: { seat: number; n: number; way: -1 | 0 | 1 } | null }
const numbers: Engine<NumbersState, At> = {
  min: 2, max: 6,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: 0, secret: rng(100) + 1, lo: 1, hi: 100, wins: players.map(() => 0), round: 1, last: null }),
  move(s0, p, m, { rng }) {
    const s = copy(s0, p);
    must(m.t === 'at' && m.i >= s.lo && m.i <= s.hi, `Choose a number from ${s.lo} to ${s.hi}.`);
    s.last = { seat: s.turn, n: m.i, way: Math.sign(s.secret - m.i) as -1 | 0 | 1 };
    if (m.i < s.secret) s.lo = m.i + 1; else if (m.i > s.secret) s.hi = m.i - 1;
    else { s.wins[s.turn]++; if (s.round === 5) { s.over = true; return s; } s.round++; s.secret = rng(100) + 1; s.lo = 1; s.hi = 100; }
    pass(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, lo: s.lo, hi: s.hi, wins: s.wins, round: s.round, last: s.last }),
  hand: () => null, auto: (s) => ({ t: 'at', i: (s.lo + s.hi) >> 1 }),
  drop: (s, p) => leave(s, p, pass), score: (s) => s.wins,
};

/* Tambola: a ticket each, the players call the numbers in turn, the server marks */
const PRIZES = { five: 1, top: 1, middle: 1, bottom: 1, full: 3 } as const;
type Prize = keyof typeof PRIZES;
export interface TambolaState extends Base { tickets: number[][]; pool: number[]; called: number[]; prizes: Partial<Record<Prize, number[]>> }
/** Three rows of nine: five numbers in each row, the tens in their columns. 0 is an empty place. */
export function ticket(rng: Ctx['rng']) {
  const t = Array<number>(27).fill(0);
  for (let row = 0; row < 3; row++) for (const c of shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], rng).slice(0, 5)) t[row * 9 + c] = -1;
  for (let c = 0; c < 9; c++) {
    const rows = [0, 1, 2].filter((r) => t[r * 9 + c]), from = c === 0 ? 1 : c * 10, count = c === 0 ? 9 : c === 8 ? 11 : 10;
    const picked = shuffle(Array.from({ length: count }, (_, i) => from + i), rng).slice(0, rows.length).sort((a, b) => a - b);
    rows.forEach((r, k) => { t[r * 9 + c] = picked[k]; });
  }
  return t;
}
const tambola: Engine<TambolaState, { t: 'draw' }> = {
  min: 2, max: 12,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: 0, tickets: players.map(() => ticket(rng)), pool: shuffle(Array.from({ length: 90 }, (_, i) => i + 1), rng), called: [], prizes: {} }),
  move(s0, p, m) {
    const s = copy(s0, p);
    must(m.t === 'draw', 'Call a number.');
    s.called.push(s.pool.pop()!);
    const has = new Set(s.called), marks = (seat: number, a = 0, b = 27) => s.tickets[seat].slice(a, b).filter((n) => has.has(n)).length;
    const done: Record<Prize, (seat: number) => boolean> = { five: (i) => marks(i) >= 5, top: (i) => marks(i, 0, 9) === 5, middle: (i) => marks(i, 9, 18) === 5, bottom: (i) => marks(i, 18) === 5, full: (i) => marks(i) === 15 };
    for (const k of Object.keys(PRIZES) as Prize[]) if (!s.prizes[k]) { const who = s.players.flatMap((x, i) => (!s.out.includes(x) && done[k](i) ? [i] : [])); if (who.length) s.prizes[k] = who; }
    if (s.prizes.full || !s.pool.length) s.over = true; else pass(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, called: s.called, prizes: s.prizes, marks: s.tickets.map((t) => t.filter((n) => s.called.includes(n)).length) }),
  hand: (s, p) => s.tickets[s.players.indexOf(p)]?.map(String) ?? null,
  auto: () => ({ t: 'draw' }), drop: (s, p) => leave(s, p, pass),
  score: (s) => s.players.map((_, i) => (Object.keys(PRIZES) as Prize[]).reduce((n, k) => n + (s.prizes[k]?.includes(i) ? PRIZES[k] : 0), 0)),
};

/* Draughts: taking is a must, kings go both ways */
const cell = (x: number, y: number) => (x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1);
export interface DraughtsState extends Base { board: string[]; chain: number | null; quiet: number; winner: number | null; last: [number, number] | null }
export function draughtsMoves(s: Pick<DraughtsState, 'board' | 'chain' | 'turn'>): { from: number; to: number; hit: number }[] {
  const own = s.turn === 0 ? 'w' : 'b', go: { from: number; to: number; hit: number }[] = [], take: typeof go = [];
  s.board.forEach((c, i) => {
    if (c.toLowerCase() !== own || (s.chain !== null && s.chain !== i)) return;
    const x = i % 8, y = i >> 3;
    for (const dy of c === 'W' || c === 'B' ? [-1, 1] : [own === 'w' ? -1 : 1]) for (const dx of [-1, 1]) {
      const a = cell(x + dx, y + dy), b = cell(x + 2 * dx, y + 2 * dy);
      if (a >= 0 && s.board[a] === '.') go.push({ from: i, to: a, hit: -1 });
      else if (b >= 0 && s.board[b] === '.' && s.board[a].toLowerCase() !== own) take.push({ from: i, to: b, hit: a });
    }
  });
  return take.length ? take : s.chain !== null ? [] : go;
}
const draughts: Engine<DraughtsState, At> = {
  min: 2, max: 2,
  init: (players) => ({ players, out: [], over: false, turn: 0, board: Array.from({ length: 64 }, (_, i) => ((i % 8) + (i >> 3)) % 2 === 0 ? '.' : i < 24 ? 'b' : i >= 40 ? 'w' : '.'), chain: null, quiet: 0, winner: null, last: null }),
  move(s0, p, m) {
    const s = copy(s0, p), me = s.turn, all = draughtsMoves(s), go = m.t === 'at' ? all.find((x) => x.from === m.i && x.to === m.to) : undefined;
    must(go, all.some((x) => x.hit >= 0) ? 'You must take a piece.' : 'That piece cannot move there.');
    const piece = s.board[go.from], king = piece !== piece.toUpperCase() && (go.to >> 3) === (me === 0 ? 0 : 7);
    s.board[go.from] = '.'; s.board[go.to] = king ? piece.toUpperCase() : piece; s.last = [go.from, go.to]; s.chain = null;
    s.quiet = go.hit >= 0 || piece !== piece.toUpperCase() ? 0 : s.quiet + 1;
    if (go.hit >= 0) {
      s.board[go.hit] = '.'; s.chain = go.to;
      if (!king && draughtsMoves(s).length) return s; // takes another one
      s.chain = null;
    }
    s.turn = 1 - me;
    if (!draughtsMoves(s).length) { s.over = true; s.winner = me; } else if (s.quiet >= 50) s.over = true;
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, board: s.board.join(''), last: s.last, moves: s.over ? [] : draughtsMoves(s).map((x) => `${x.from}-${x.to}`) }),
  hand: () => null, auto(s) { const { from, to } = draughtsMoves(s)[0]; return { t: 'at', i: from, to }; },
  drop: (s, p) => leave(s, p, pass), score: (s) => duel(s.winner),
};

/* Shatranj: chess with every rule; a pawn at the end becomes a queen. Square 0 is a8, 63 is h1. */
export interface ChessState extends Base { board: string[]; castle: string; ep: number; quiet: number; seen: Record<string, number>; winner: number | null; why: string; last: [number, number] | null }
type Side = Pick<ChessState, 'board' | 'castle' | 'ep' | 'turn'>;
const isWhite = (c: string) => c !== '.' && c === c.toUpperCase();
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]], BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]], KING = [...ROOK, ...BISHOP];
function attacked(b: string[], sq: number, white: boolean) {
  const x = sq % 8, y = sq >> 3, is = (i: number, kinds: string) => i >= 0 && b[i] !== '.' && isWhite(b[i]) === white && kinds.includes(b[i].toLowerCase());
  for (const dx of [-1, 1]) if (is(cell(x + dx, y + (white ? 1 : -1)), 'p')) return true;
  if (KNIGHT.some(([dx, dy]) => is(cell(x + dx, y + dy), 'n')) || KING.some(([dx, dy]) => is(cell(x + dx, y + dy), 'k'))) return true;
  for (const [dirs, kinds] of [[ROOK, 'rq'], [BISHOP, 'bq']] as const) for (const [dx, dy] of dirs) for (let k = 1; ; k++) {
    const i = cell(x + dx * k, y + dy * k);
    if (i < 0) break;
    if (b[i] !== '.') { if (is(i, kinds)) return true; break; }
  }
  return false;
}
const inCheck = (b: string[], white: boolean) => attacked(b, b.indexOf(white ? 'K' : 'k'), !white);
/** The board after a move that is known to be possible. */
function chessGo(s: Side, from: number, to: number): Side {
  const b = [...s.board], p = b[from], kind = p.toLowerCase(), white = isWhite(p);
  if (kind === 'p' && to === s.ep) b[to + (white ? 8 : -8)] = '.';
  if (kind === 'k' && Math.abs(to - from) === 2) { const [r, t] = to > from ? [from + 3, from + 1] : [from - 4, from - 1]; b[t] = b[r]; b[r] = '.'; }
  b[to] = kind === 'p' && (to < 8 || to > 55) ? (white ? 'Q' : 'q') : p; b[from] = '.';
  const lost: Record<number, string> = { 60: 'KQ', 4: 'kq', 63: 'K', 56: 'Q', 7: 'k', 0: 'q' }, gone = (lost[from] ?? '') + (lost[to] ?? '');
  return { board: b, turn: 1 - s.turn, castle: [...s.castle].filter((c) => !gone.includes(c)).join(''), ep: kind === 'p' && Math.abs(to - from) === 16 ? (from + to) / 2 : -1 };
}
export function chessMoves(s: Side): [number, number][] {
  const white = s.turn === 0, { board: b } = s, all: [number, number][] = [];
  b.forEach((p, i) => {
    if (p === '.' || isWhite(p) !== white) return;
    const x = i % 8, y = i >> 3, kind = p.toLowerCase(), add = (to: number) => { if (to < 0 || (b[to] !== '.' && isWhite(b[to]) === white)) return false; all.push([i, to]); return b[to] === '.'; };
    if (kind === 'p') {
      const up = white ? -1 : 1, one = cell(x, y + up);
      if (one >= 0 && b[one] === '.') { all.push([i, one]); if (y === (white ? 6 : 1) && b[cell(x, y + 2 * up)] === '.') all.push([i, cell(x, y + 2 * up)]); }
      for (const dx of [-1, 1]) { const to = cell(x + dx, y + up); if (to >= 0 && (to === s.ep || (b[to] !== '.' && isWhite(b[to]) !== white))) all.push([i, to]); }
    } else if (kind === 'n' || kind === 'k') for (const [dx, dy] of kind === 'n' ? KNIGHT : KING) add(cell(x + dx, y + dy));
    else for (const [dx, dy] of kind === 'r' ? ROOK : kind === 'b' ? BISHOP : KING) for (let k = 1; add(cell(x + dx * k, y + dy * k)); k++);
    if (kind === 'k' && !attacked(b, i, !white)) {
      if (s.castle.includes(white ? 'K' : 'k') && b[i + 1] === '.' && b[i + 2] === '.' && !attacked(b, i + 1, !white)) all.push([i, i + 2]);
      if (s.castle.includes(white ? 'Q' : 'q') && b[i - 1] === '.' && b[i - 2] === '.' && b[i - 3] === '.' && !attacked(b, i - 1, !white)) all.push([i, i - 2]);
    }
  });
  return all.filter(([from, to]) => !inCheck(chessGo(s, from, to).board, white));
}
const chessKey = (s: Side) => `${s.board.join('')}${s.turn}${s.castle}${s.ep}`;
const shatranj: Engine<ChessState, At> = {
  min: 2, max: 2,
  init: (players) => ({ players, out: [], over: false, turn: 0, board: [...'rnbqkbnrpppppppp', ...Array<string>(32).fill('.'), ...'PPPPPPPPRNBQKBNR'], castle: 'KQkq', ep: -1, quiet: 0, seen: {}, winner: null, why: '', last: null }),
  move(s0, p, m) {
    const s = copy(s0, p), me = s.turn;
    must(m.t === 'at' && chessMoves(s).some(([a, b]) => a === m.i && b === m.to), inCheck(s.board, me === 0) ? 'Your king is in check.' : 'That piece cannot move there.');
    const to = m.to!, calm = s.board[to] === '.' && s.board[m.i].toLowerCase() !== 'p';
    Object.assign(s, chessGo(s, m.i, to));
    s.last = [m.i, to]; s.quiet = calm ? s.quiet + 1 : 0;
    if (!calm) s.seen = {}; // nothing from before can come again
    const key = chessKey(s), left = s.board.filter((c) => c !== '.' && c.toLowerCase() !== 'k');
    s.seen[key] = (s.seen[key] ?? 0) + 1;
    const end = (why: string, winner: number | null = null) => { s.over = true; s.why = why; s.winner = winner; };
    if (!chessMoves(s).length) { if (inCheck(s.board, s.turn === 0)) end('mate', me); else end('stalemate'); }
    else if (s.quiet >= 100 || s.seen[key] >= 3 || !left.length || (left.length === 1 && 'bn'.includes(left[0].toLowerCase()))) end('draw');
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, board: s.board.join(''), last: s.last, why: s.why, check: inCheck(s.board, s.turn === 0) ? s.board.indexOf(s.turn === 0 ? 'K' : 'k') : null, moves: s.over ? [] : chessMoves(s).map((x) => x.join('-')) }),
  hand: () => null, auto(s) { const [i, to] = chessMoves(s)[0]; return { t: 'at', i, to }; },
  drop: (s, p) => leave(s, p, pass), score: (s) => duel(s.winner),
};

/* Carrom: white for the first seat, black for the second. Pocketing your own coin gives another shot. */
export interface CarromState extends Base { coins: Coin[]; got: number[]; queen: number; shots: number; winner: number | null; last: { seat: number; x: number; a: number; p: number; before: Coin[]; in: string[] } | null }
const SHOTS = 120;
const carrom: Engine<CarromState, { t: 'shoot'; x: number; a: number; p: number }> = {
  min: 2, max: 2,
  init: (players, { rng }) => ({ players, out: [], over: false, turn: rng(2), coins: rack(), got: [0, 0], queen: -1, shots: 0, winner: null, last: null }),
  move(s0, p, m) {
    const s = copy(s0, p), me = s.turn, own = me ? 'b' : 'w';
    must(m.t === 'shoot', 'Shoot the striker.');
    must(free(mine(s.coins, me), m.x), 'A coin is in the way. Move the striker.');
    const a = (m.a * Math.PI) / 1800, d = me ? -1 : 1, before = s.coins;
    const r = slide(before, me ? BOARD - m.x : m.x, me ? LINE : BOARD - LINE, Math.cos(a) * d, -Math.sin(a) * d, m.p);
    s.coins = r.coins; s.shots++; s.last = { seat: me, x: m.x, a: m.a, p: m.p, before, in: r.pocketed };
    for (const k of r.pocketed) if (k === 'q') s.queen = me; else if (k !== 's') s.got[k === 'w' ? 0 : 1]++;
    const foul = r.pocketed.includes('s'), clear = [0, 1].filter((i) => s.got[i] === 9);
    if (clear.length) { s.over = true; s.winner = clear.includes(me) ? me : clear[0]; return s; }
    // The striker in a pocket costs a coin and the turn.
    if (foul && s.got[me]) { s.got[me]--; s.coins.push([...backTo(s.coins), own]); }
    if (s.shots >= SHOTS) { s.over = true; return s; }
    if (foul || !r.pocketed.some((k) => k === own || k === 'q')) pass(s);
    return s;
  },
  view: (s) => ({ players: s.players, turn: s.turn, coins: s.coins, got: s.got, queen: s.queen, shots: s.shots, last: s.last }),
  hand: () => null, auto: (s) => ({ t: 'shoot', ...aim(mine(s.coins, s.turn), s.turn ? 'b' : 'w', s.shots) }),
  drop: (s, p) => leave(s, p, pass),
  score: (s) => s.got.map((n, i) => n + (s.queen === i ? 3 : 0) + (s.winner === i ? 20 : 0)),
};

export const BOARD_GAMES = Object.fromEntries(Object.entries({ carrom, snakes, tictac, four, rps, memory, numbers, tambola, draughts, shatranj }).map(([k, e]) => [`mini:${k}`, e as unknown as Engine<Base, unknown>]));
