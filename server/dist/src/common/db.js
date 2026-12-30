var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { CONFIG } from './config.js';
// Money columns are bigint. Refuse, rather than round, anything a JavaScript number cannot hold exactly.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => {
    const n = Number(v);
    if (!Number.isSafeInteger(n))
        throw new Error(`integer out of range: ${v}`);
    return n;
});
// sum(bigint) is numeric.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (v) => {
    const n = Number(v);
    if (/^-?\d+$/.test(v) && !Number.isSafeInteger(n))
        throw new Error(`integer out of range: ${v}`);
    return n;
});
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
const wrap = (c) => ({
    query: async (t, v) => (await c.query(t, v)).rows,
    one: async (t, v) => (await c.query(t, v)).rows[0],
});
let Db = class Db {
    pool;
    sql;
    constructor(config) {
        this.pool = new pg.Pool({ connectionString: config.DATABASE_URL, max: 20, statement_timeout: 15_000, idle_in_transaction_session_timeout: 15_000 });
        this.pool.on('error', (e) => console.error('database connection lost', e.message));
        this.sql = wrap(this.pool);
    }
    query(t, v) { return this.sql.query(t, v); }
    one(t, v) { return this.sql.one(t, v); }
    /** Runs fn in one transaction. Deadlocks are retried, so fn must have no outside effects. */
    async tx(fn) {
        for (let attempt = 1;; attempt++) {
            const c = await this.pool.connect();
            let broken;
            try {
                await c.query('BEGIN');
                const r = await fn(wrap(c));
                await c.query('COMMIT');
                return r;
            }
            catch (e) {
                await c.query('ROLLBACK').catch((x) => { broken = x; });
                if (!['40P01', '40001'].includes(e.code ?? '') || attempt >= 4)
                    throw e;
            }
            finally {
                c.release(broken);
            }
        }
    }
    async onModuleDestroy() { await this.pool.end(); }
};
Db = __decorate([
    Injectable(),
    __param(0, Inject(CONFIG))
], Db);
export { Db };
/** True when a query failed because of the named unique constraint or index. */
export const isDuplicate = (e, constraint) => {
    const x = e;
    return x?.code === '23505' && (!constraint || x.constraint === constraint);
};
