import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
const DIR = fileURLToPath(new URL('../../../migrations/', import.meta.url));
/** Applies new migrations in order, each in its own transaction. A changed old migration is an error. */
export async function migrate(url, log = () => { }) {
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
        await c.query('SELECT pg_advisory_lock(727001)');
        await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
        const done = new Map((await c.query('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
        for (const name of (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort()) {
            const sql = await readFile(DIR + name, 'utf8'), sum = createHash('sha256').update(sql).digest('hex');
            if (done.has(name)) {
                if (done.get(name) !== sum)
                    throw new Error(`${name} was changed after it was applied. Add a new migration instead.`);
                continue;
            }
            await c.query('BEGIN');
            try {
                await c.query(sql);
                await c.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, sum]);
                await c.query('COMMIT');
            }
            catch (e) {
                await c.query('ROLLBACK');
                throw new Error(`${name}: ${e.message}`);
            }
            log(`applied ${name}`);
        }
    }
    finally {
        await c.end();
    }
}
