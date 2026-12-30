// Test helper for scripts/app-e2e.sh: gives Purchased Coins to a user, through the ledger, on a throwaway database only.
import pg from '../server/node_modules/pg/lib/index.js';
import { post } from '../server/dist/src/ledger/ledger.js';

const url = process.env.TEST_DATABASE ?? '', [user, coins] = process.argv.slice(2);
if (!/^mehfil_app_\d+$/.test(new URL(url).pathname.slice(1))) throw new Error('only for the database scripts/app-e2e.sh makes');
const c = new pg.Client(url);
await c.connect();
const query = async (t, v) => (await c.query(t, v)).rows, tx = { query, one: async (t, v) => (await query(t, v))[0] };
await c.query('BEGIN');
await post(tx, { type: 'promotion', reference: `app-e2e:${user}`, reason: 'app-e2e', entries: [{ user, account: 'purchased_coins', amount: +coins }, { account: 'sys_coins_issued', amount: -coins }] });
await c.query('COMMIT');
await c.end();
