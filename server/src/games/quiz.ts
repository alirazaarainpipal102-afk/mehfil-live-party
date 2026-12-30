import { must, playing, shuffle, type Base, type Ctx } from './engines.js';

/** Trivia (choose an answer) and the word game (put the letters in order). Everybody answers at the same time. */
export interface Question { id: string; text: string; choices: string[]; answer: string; letters: string[] }
export interface Rules { seconds: number; perCorrect: number; speedBonus: number }
export interface QuizState extends Base {
  rules: Rules; questions: Question[]; index: number; phase: 'question' | 'reveal'; /** When this phase began. */ since: number;
  /** For this question: what each player gave, and the points for it. */
  given: Record<string, { answer: string; right: boolean; points: number; tries: number; done: boolean }>;
  scores: number[];
}
export type QuizMove = { t: 'answer'; index: number; answer: string };
export const REVEAL_MS = 4000, TRIES = 10, QUIZ = { min: 1, max: 8 };

/** The same word however it was typed: no marks, and one form of the letters that Arabic and Urdu keyboards write differently. */
export const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\p{M}\u0640\u200c\u200d]/gu, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[هة]/g, 'ہ').replace(/[^\p{L}\p{N}]/gu, '');
/** The letters in another order than the word itself. */
export function mix(word: string, rng: Ctx['rng']) {
  const letters = [...plain(word)];
  for (let i = 0; i < 20; i++) { const m = shuffle([...letters], rng); if (m.join('') !== letters.join('')) return m; }
  return letters.reverse();
}

export function startQuiz(players: string[], rows: { id: string; question: string; choices: string[]; answer: string }[], rules: Rules, { rng, now }: Ctx): QuizState {
  return {
    players, out: [], over: false, turn: 0, rules, index: 0, phase: 'question', since: now, given: {}, scores: players.map(() => 0),
    questions: rows.map((q) => ({ id: q.id, text: q.question, choices: shuffle([...q.choices], rng), answer: q.answer, letters: q.choices.length ? [] : mix(q.answer, rng) })),
  };
}
export const quizEnds = (s: QuizState) => s.since + (s.phase === 'question' ? s.rules.seconds * 1000 : REVEAL_MS);
const reveal = (s: QuizState, now: number) => { s.phase = 'reveal'; s.since = now; };
const settle = (s: QuizState, now: number) => { if (s.phase === 'question' && playing(s).every((p) => s.given[p]?.done)) reveal(s, now); };

export function answer(s0: QuizState, p: string, m: QuizMove, { now }: Ctx): QuizState {
  must(!s0.over, 'The game is over.');
  must(m.t === 'answer' && m.index === s0.index && s0.phase === 'question' && now < quizEnds(s0), 'Time is up for this question.');
  const s = structuredClone(s0), q = s.questions[s.index], old = s.given[p], word = !q.choices.length;
  must(!old?.done, 'You already answered.');
  must(word || q.choices.includes(m.answer), 'Choose one of the answers.');
  const right = word ? plain(m.answer) === plain(q.answer) : m.answer === q.answer, tries = (old?.tries ?? 0) + 1, left = 1 - (now - s.since) / (s.rules.seconds * 1000);
  const points = right ? s.rules.perCorrect + Math.round(s.rules.speedBonus * Math.max(0, Math.min(1, left))) : 0;
  // A wrong word may be tried again; a wrong choice may not.
  s.given[p] = { answer: m.answer.slice(0, 60), right, points, tries, done: right || !word || tries >= TRIES };
  s.scores[s.players.indexOf(p)] += points;
  settle(s, now);
  return s;
}
/** Time is over: show the answer, or go to the next question. */
export function advance(s0: QuizState, { now }: Ctx): QuizState {
  const s = structuredClone(s0);
  if (s.phase === 'question') reveal(s, now);
  else if (s.index + 1 >= s.questions.length) s.over = true;
  else { s.index++; s.phase = 'question'; s.since = now; s.given = {}; }
  return s;
}
export function dropQuiz(s0: QuizState, p: string, { now }: Ctx): QuizState {
  const s = structuredClone(s0);
  if (s.over || s.out.includes(p) || !s.players.includes(p)) return s;
  s.out.push(p);
  if (!playing(s).length) s.over = true; else settle(s, now);
  return s;
}
/** The right answer and the answers of others are sent only once the question is over. */
export function quizView(s: QuizState, me: string) {
  const q = s.questions[s.index], shown = s.phase === 'reveal' || s.over, mine = s.given[me];
  return {
    index: s.index, total: s.questions.length, phase: s.phase, seconds: s.rules.seconds, question: q.text, choices: q.choices, letters: q.letters, scores: s.scores,
    answer: shown ? q.answer : null, mine: mine ? { answer: mine.answer, done: mine.done, triesLeft: TRIES - mine.tries, right: shown || !q.choices.length ? mine.right : null, points: shown ? mine.points : null } : null,
    answered: s.players.filter((p) => s.given[p]?.done), right: shown ? s.players.filter((p) => s.given[p]?.right) : [],
  };
}
