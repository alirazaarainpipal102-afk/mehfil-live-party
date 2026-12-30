import type { Sql } from '../common/db.js';

/**
 * Play points: free, given once a day, used only in games of chance. They cannot be bought, sent, exchanged or withdrawn, and have
 * nothing to do with coins. This is the only place that writes them; the database refuses anything else.
 */
export type PlayKind = 'daily' | 'bet' | 'win' | 'buy_in' | 'cash_out' | 'refund';
export const postPlay = async (tx: Sql, user: string, amount: number, kind: PlayKind, game: string, reference: string) =>
  (await tx.one('INSERT INTO play_entries (user_id, amount, balance_after, kind, game_key, reference) VALUES ($1,$2,0,$3,$4,$5) RETURNING balance_after AS n', [user, amount, kind, game, reference]))!.n as number;
/** With `lock`, nobody else can use them until this transaction ends. */
export const playPoints = async (sql: Sql, user: string, lock = false) => ((await sql.one(`SELECT balance AS n FROM play_accounts WHERE user_id = $1${lock ? ' FOR UPDATE' : ''}`, [user]))?.n as number | undefined) ?? 0;
