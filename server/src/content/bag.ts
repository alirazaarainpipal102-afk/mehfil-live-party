import type { Sql } from '../common/db.js';

/** One change to a person's items and memberships at a time. Take it before anything touches their wallet. */
export const lockBag = (tx: Sql, userId: string) => tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('bag:' || $1::text, 0))`, [userId]);
