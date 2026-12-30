import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';
import { CONFIG, type Config } from './config.js';

// Money columns are bigint. Refuse, rather than round, anything a JavaScript number cannot hold exactly.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`integer out of range: ${v}`);
  return n;
});
// sum(bigint) is numeric.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => {
  const n = Number(v);
  if (/^-?\d+$/.test(v) && !Number.isSafeInteger(n)) throw new Error(`integer out of range: ${v}`);
  return n;
});
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export type Row = Record<string, any>;
export interface Sql {
  query<T extends Row = Row>(text: string, values?: unknown[]): Promise<T[]>;
  one<T extends Row = Row>(text: string, values?: unknown[]): Promise<T | undefined>;
}

const wrap = (c: { query: (t: string, v?: unknown[]) => Promise<{ rows: any[] }> }): Sql => ({
  query: async (t, v) => (await c.query(t, v)).rows,
  one: async (t, v) => (await c.query(t, v)).rows[0],
});

@Injectable()
export class Db implements Sql, OnModuleDestroy {
  readonly pool: pg.Pool;
  private readonly sql: Sql;
  constructor(@Inject(CONFIG) config: Config) {
    this.pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 20, statement_timeout: 15_000, idle_in_transaction_session_timeout: 15_000 });
    this.pool.on('error', (e) => console.error('database connection lost', e.message));
    this.sql = wrap(this.pool);
  }
  query<T extends Row = Row>(t: string, v?: unknown[]) { return this.sql.query<T>(t, v); }
  one<T extends Row = Row>(t: string, v?: unknown[]) { return this.sql.one<T>(t, v); }

  /** Runs fn in one transaction. Deadlocks are retried, so fn must have no outside effects. */
  async tx<R>(fn: (tx: Sql) => Promise<R>): Promise<R> {
    for (let attempt = 1; ; attempt++) {
      const c = await this.pool.connect();
      let broken: Error | undefined;
      try {
        await c.query('BEGIN');
        const r = await fn(wrap(c));
        await c.query('COMMIT');
        return r;
      } catch (e) {
        await c.query('ROLLBACK').catch((x: Error) => { broken = x; });
        if (!['40P01', '40001'].includes((e as { code?: string }).code ?? '') || attempt >= 4) throw e;
      } finally {
        c.release(broken);
      }
    }
  }
  async onModuleDestroy() { await this.pool.end(); }
}

/** True when a query failed because of the named unique constraint or index. */
export const isDuplicate = (e: unknown, constraint?: string) => {
  const x = e as { code?: string; constraint?: string };
  return x?.code === '23505' && (!constraint || x.constraint === constraint);
};
