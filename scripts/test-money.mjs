// Test helper for scripts/app-e2e.sh, on the throwaway database only.
//   coins <user> <n> | earnings <user> <n>   through the ledger
//   open                                     opens purchases and withdrawals and adds a package
import pg from '../server/node_modules/pg/lib/index.js';
import { post } from '../server/dist/src/ledger/ledger.js';

const url = process.env.TEST_DATABASE ?? '', [what, user, n] = process.argv.slice(2);
if (!/^mehfil_app_\d+$/.test(new URL(url).pathname.slice(1))) throw new Error('only for the database scripts/app-e2e.sh makes');
const c = new pg.Client(url);
await c.connect();
const query = async (t, v) => (await c.query(t, v)).rows, tx = { query, one: async (t, v) => (await query(t, v))[0] };
await c.query('BEGIN');
if (what === 'open') {
  await query(`UPDATE app_settings SET value = 'true' WHERE key IN ('payments_enabled','withdrawals_enabled','seller_trading_enabled')`);
  await query(`UPDATE payment_methods SET enabled = true, instructions = 'Test only: send nothing' WHERE key = 'easypaisa'`);
  await query(`INSERT INTO recharge_packages (name, coins, bonus_coins, price_paisa) VALUES ('Test', 1000000, 0, 30000)`);
} else {
  const [account, system] = { coins: ['purchased_coins', 'sys_coins_issued'], earnings: ['eligible_earnings', 'sys_earnings_issued'] }[what];
  await post(tx, { type: 'promotion', reference: `app-e2e:${what}:${user}:${n}`, reason: 'app-e2e', entries: [{ user, account, amount: +n }, { account: system, amount: -n }] });
}
await c.query('COMMIT');
await c.end();
