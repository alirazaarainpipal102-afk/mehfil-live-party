import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { addArtwork } from './artwork.js';

const DIR = fileURLToPath(new URL('../../../migrations/', import.meta.url));

/** Applies new migrations in order, each in its own transaction, then adds our own artwork. A changed old migration is an error. */
export async function migrate(url: string, log: (s: string) => void = () => {}) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query('SELECT pg_advisory_lock(727001)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Map((await c.query('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name as string, r.checksum as string]));
    for (const name of (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = await readFile(DIR + name, 'utf8'), sum = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) {
        if (done.get(name) !== sum) throw new Error(`${name} was changed after it was applied. Add a new migration instead.`);
        continue;
      }
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, sum]);
        await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw new Error(`${name}: ${(e as Error).message}`); }
      log(`applied ${name}`);
    }
    await c.query('BEGIN');
    try {
      const n = await addArtwork(c);
      await c.query('COMMIT');
      if (n) log(`added ${n} pictures for the membership levels`);
    } catch (e) { await c.query('ROLLBACK'); throw e; }
  } finally { await c.end(); }
}
