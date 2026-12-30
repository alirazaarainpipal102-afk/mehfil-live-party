import { z } from 'zod';

/** Games that are played at a table and give points. */
export const GAMES = ['ludo', 'trivia', 'word', 'mini', 'teenpatti'] as const;
/** Games whose points count in the player ranking and in tournaments. Games of chance never do. */
export const RANKED = ['ludo', 'trivia', 'word', 'mini'] as const;
export const rankedParam = z.enum(RANKED);
export type Game = (typeof GAMES)[number];
export const gameParam = z.enum(GAMES);
export const LEVELS = { mixed: [1, 5], easy: [1, 2], hard: [3, 5] } as const;
export const MODES: Record<Game, readonly [string, ...string[]]> = { ludo: ['classic', 'quick'], trivia: ['mixed', 'easy', 'hard'], word: ['mixed', 'easy', 'hard'], mini: ['cards', 'domino', 'truth', 'carrom', 'snakes', 'tictac', 'four', 'rps', 'memory', 'numbers', 'tambola', 'draughts', 'shatranj'], teenpatti: ['simple', 'pro', 'plus'] };
export const isQuiz = (g: string) => g === 'trivia' || g === 'word';

const whole = (min: number, max: number) => z.number().int().min(min).max(max);
const table = (g: Game, seconds: number) => ({
  modes: z.array(z.enum(MODES[g])).min(1).refine((m) => new Set(m).size === m.length, 'a mode is listed twice').default([...MODES[g]]),
  /** Time for a turn or a question. */
  seconds: whole(10, 120).default(seconds),
  /** Ranking points for the first four places. */
  points: z.tuple([whole(0, 1000), whole(0, 1000), whole(0, 1000), whole(0, 1000)]).refine((p) => p.every((x, i) => !i || x <= p[i - 1]), 'a better place must not give fewer points').default([30, 15, 8, 4]),
  /** Only this many games a day give a person points. */
  dailyCounted: whole(0, 500).default(20),
});
const quiz = (g: Game, seconds: number) => z.object({ ...table(g, seconds), questions: whole(3, 20).default(10), perCorrect: whole(1, 1000).default(100), speedBonus: whole(0, 1000).default(50) }).strict();
const none = z.literal(0);
/** Played for play points, so it gives no ranking points. */
const patti = z.object({ ...table('teenpatti', 25), points: z.tuple([none, none, none, none]).default([0, 0, 0, 0]), dailyCounted: none.default(0) }).strict();
export const CONFIG_OF = { teenpatti: patti, ludo: z.object(table('ludo', 25)).strict(), mini: z.object(table('mini', 25)).strict(), trivia: quiz('trivia', 15), word: quiz('word', 40) };
export type GameConfig = z.output<typeof CONFIG_OF.ludo> & Partial<Pick<z.output<typeof CONFIG_OF.trivia>, 'questions' | 'perCorrect' | 'speedBonus'>>;
/** Missing values fall back to the ones above. */
export const configOf = (g: Game, saved: unknown) => CONFIG_OF[g].parse(saved ?? {}) as GameConfig;

/** A round of a game of chance: how long people can choose, and how many play points one person can use in it. */
const limits = { minBet: whole(1, 10_000).default(10), maxRound: whole(10, 1_000_000).default(5000) };
const sane = (c: { minBet: number; maxRound: number }) => c.minBet <= c.maxRound;
export const ROUND_CONFIG = z.object({ seconds: whole(10, 60).default(20), ...limits }).strict().refine(sane, 'the least must not be above the most');
export const LINE_CONFIG = z.object(limits).strict().refine(sane, 'the least must not be above the most');
export const POINTS_CONFIG = z.object({ /** Free play points once a day. */ daily: whole(100, 1_000_000).default(5000) }).strict();
