import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once, post } from '../src/ledger/ledger.js';
import { Wallets } from '../src/ledger/wallets.js';
import { newUser, setup } from './helpers.js';
let t;
before(async () => { t = await setup(); });
after(() => t.close());
let ref = 0;
const GUARD = /permission denied|append-only|only through ledger|start empty/;
const give = (user, amount) => t.db.tx((tx) => post(tx, { type: 'promotion', reference: `test:${++ref}`, entries: [{ user, account: 'purchased_coins', amount }, { account: 'sys_coins_issued', amount: -amount }] }));
const gift = (from, to, coins, reference = `gift:${++ref}`) => t.db.tx((tx) => post(tx, { type: 'gift', reference, entries: [
        { user: from, account: 'purchased_coins', amount: -coins }, { account: 'sys_coins_spent', amount: coins },
        { user: to, account: 'eligible_earnings', amount: coins / 2 }, { account: 'sys_earnings_issued', amount: -coins / 2 }
    ] }));
const wallet = (u) => t.app.get(Wallets).balances(u);
test('coins and earnings stay separate and history adds up', async () => {
    const [a, b] = [await newUser(t), await newUser(t)];
    await give(a.userId, 1000);
    await gift(a.userId, b.userId, 400);
    assert.equal((await wallet(a.userId)).purchasedCoins, 600);
    const w = await wallet(b.userId);
    assert.deepEqual([w.purchasedCoins, w.eligibleEarnings], [0, 200]);
    const h = await t.app.get(Wallets).history(a.userId, { limit: 10 });
    assert.deepEqual(h.map((x) => [x.amount, x.balanceAfter]), [[-400, 600], [1000, 1000]]);
});
test('twenty gifts racing for the same coins cannot overspend', async () => {
    const [a, b] = [await newUser(t), await newUser(t)];
    await give(a.userId, 1000);
    const r = await Promise.allSettled(Array.from({ length: 20 }, () => gift(a.userId, b.userId, 300)));
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 3);
    assert.equal((await wallet(a.userId)).purchasedCoins, 100);
});
test('gifts in both directions at once do not deadlock', async () => {
    const [a, b] = [await newUser(t), await newUser(t)];
    await give(a.userId, 10_000);
    await give(b.userId, 10_000);
    await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? gift(a.userId, b.userId, 100) : gift(b.userId, a.userId, 100))));
    assert.equal((await wallet(a.userId)).purchasedCoins, 8000);
});
test('one reference posts once, and once() returns the first result', async () => {
    const [a, b] = [await newUser(t), await newUser(t)];
    await give(a.userId, 1000);
    const r = await Promise.allSettled([1, 2, 3].map(() => gift(a.userId, b.userId, 100, 'gift:same')));
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
    let runs = 0;
    const go = () => t.db.tx((tx) => once(tx, a.userId, 'request-1', 'test', async () => ({ n: ++runs })));
    assert.deepEqual(await Promise.all([go(), go(), go()]), [{ n: 1 }, { n: 1 }, { n: 1 }]);
    await assert.rejects(t.db.tx((tx) => once(tx, a.userId, 'request-1', 'other', async () => ({}))), /something else/);
});
test('unbalanced or mixed-unit transactions are refused', async () => {
    const a = await newUser(t);
    const attempt = (entries) => t.db.tx((tx) => post(tx, { type: 'promotion', reference: `bad:${++ref}`, entries }));
    await assert.rejects(attempt([{ user: a.userId, account: 'purchased_coins', amount: 5 }]), /not balanced/);
    // Sums to zero only if coins and earnings are mixed.
    await assert.rejects(attempt([{ user: a.userId, account: 'purchased_coins', amount: 5 }, { account: 'sys_earnings_issued', amount: -5 }]), /not balanced/);
    await assert.rejects(attempt([{ user: a.userId, account: 'purchased_coins', amount: 0.5 }, { account: 'sys_coins_issued', amount: -0.5 }]), /invalid/);
    assert.equal((await wallet(a.userId)).purchasedCoins, 0);
});
test('nobody can edit a balance or rewrite history, not even the database owner by accident', async () => {
    const a = await newUser(t);
    await give(a.userId, 100);
    for (const sql of [
        `UPDATE accounts SET balance = 999999 WHERE user_id = '${a.userId}'`,
        `INSERT INTO accounts (user_id, kind, balance) VALUES ('${a.userId}', 'eligible_earnings', 5)`,
        'UPDATE ledger_entries SET amount = amount * 2', 'DELETE FROM ledger_entries', 'DELETE FROM ledger_transactions', 'DELETE FROM accounts',
    ]) {
        await assert.rejects(t.db.query(sql), GUARD, `server role: ${sql}`);
        await assert.rejects(t.owner.query(sql), GUARD, `owner: ${sql}`);
    }
    await assert.rejects(t.owner.query('TRUNCATE ledger_entries CASCADE'));
    await assert.rejects(t.db.query('ALTER TABLE accounts DISABLE TRIGGER accounts_guard'), /owner/);
    assert.equal((await wallet(a.userId)).purchasedCoins, 100);
});
test('Golden Glory: exactly ten fixed prices, and completion needs ten real gifts', async () => {
    const { rows } = await t.owner.query('SELECT price_coins FROM gifts WHERE golden_glory_position IS NOT NULL ORDER BY golden_glory_position');
    assert.deepEqual(rows.map((r) => Number(r.price_coins) / 1e6), [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
    const [a, b] = [await newUser(t), await newUser(t)];
    await assert.rejects(t.db.query('INSERT INTO golden_glory_completions (user_id) VALUES ($1)', [b.userId]), /not complete/);
    await give(a.userId, 275_000_000);
    const gifts = await t.db.query('SELECT id, price_coins FROM gifts WHERE golden_glory_position IS NOT NULL');
    for (const [i, g] of gifts.entries()) {
        if (i === 9)
            await assert.rejects(t.db.query('INSERT INTO golden_glory_completions (user_id) VALUES ($1)', [b.userId]), /not complete/);
        const l = await gift(a.userId, b.userId, g.price_coins);
        const tx = (await t.db.one(`INSERT INTO gift_transactions (gift_id, sender_id, receiver_id, quantity, unit_coins, total_coins, receiver_earnings, ledger_transaction_id) VALUES ($1,$2,$3,1,$4,$4,0,$5) RETURNING id`, [g.id, a.userId, b.userId, g.price_coins, l]));
        await assert.rejects(t.db.query('INSERT INTO golden_glory_collections (user_id, gift_id, gift_transaction_id) VALUES ($1,$2,$3)', [a.userId, g.id, tx.id]), /no matching/, 'the sender does not collect');
        await t.db.query('INSERT INTO golden_glory_collections (user_id, gift_id, gift_transaction_id) VALUES ($1,$2,$3)', [b.userId, g.id, tx.id]);
    }
    await t.db.query('INSERT INTO golden_glory_completions (user_id) VALUES ($1)', [b.userId]);
    await assert.rejects(t.db.query(`UPDATE gifts SET price_coins = 1 WHERE golden_glory_position = 1`));
    await assert.rejects(t.db.query(`DELETE FROM gifts WHERE golden_glory_position = 1`));
});
test('reconciliation recomputes every balance', async () => {
    const r = await t.app.get(Wallets).reconcile();
    assert.equal(r.healthy, true);
    // Simulate tampering by someone with full database control: it must be reported.
    await t.owner.query('ALTER TABLE accounts DISABLE TRIGGER accounts_guard');
    await t.owner.query(`UPDATE accounts SET balance = balance + 1 WHERE id = (SELECT id FROM accounts WHERE user_id IS NOT NULL LIMIT 1)`);
    await t.owner.query('ALTER TABLE accounts ENABLE TRIGGER accounts_guard');
    assert.equal((await t.app.get(Wallets).reconcile()).mismatches.length, 1);
});
