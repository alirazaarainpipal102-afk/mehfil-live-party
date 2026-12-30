import { migrate } from '../common/migrate.js';
const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url)
    throw new Error('Set MIGRATE_DATABASE_URL or DATABASE_URL');
await migrate(url, console.log);
console.log('database is up to date');
