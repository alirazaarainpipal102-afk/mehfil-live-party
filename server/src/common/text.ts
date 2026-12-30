import { z } from 'zod';
import type { Sql } from './db.js';
import { bad } from './errors.js';

/** Invisible characters could make a text look empty or hide its real direction. */
const HIDDEN = /[\u2066-\u2069\u202A-\u202E\u200B\uFEFF]/gu;
/** One line of text written by a person. */
export const text = (min: number, max: number) => z.string().transform((v) => v.replace(HIDDEN, ' ').replace(/\p{Cc}/gu, ' ').trim()).pipe(z.string().min(min).max(max));
/** The same, keeping line breaks. */
export const lines = (min: number, max: number) => z.string().transform((v) => v.replace(HIDDEN, ' ').replace(/\r\n?/g, '\n').replace(/(?!\n)\p{Cc}/gu, ' ').trim()).pipe(z.string().min(min).max(max));

/** Refuses texts that contain a word blocked by the administrators. */
export function refuseWords(words: string[], ...texts: (string | undefined)[]) {
  const all = texts.join('\n').normalize('NFKC').toLowerCase();
  if (words.some((w) => w && all.includes(w.normalize('NFKC').toLowerCase()))) throw bad('words_not_allowed', 'Please choose different words.');
}
export const setting = async <T>(sql: Sql, key: string) => (await sql.one('SELECT value FROM app_settings WHERE key = $1', [key]))!.value as T;
export const checkWords = async (sql: Sql, ...texts: (string | undefined)[]) => refuseWords(await setting<string[]>(sql, 'blocked_words'), ...texts);
