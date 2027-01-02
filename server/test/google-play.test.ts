import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { Limiter } from '../src/common/limiter.js';
import { post } from '../src/ledger/ledger.js';
import { GooglePlay, type PlayPurchase } from '../src/money/play.js';
import { MoneyJobs } from '../src/money/settings.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T, boss: A, finance: A, pack: any;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>>;
const PRODUCT = 'coins_1m';
const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const by = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1${url}`, { token: u.accessToken, body });
const ok = (r: { status: number; body: any }) => { assert.ok(r.status < 300, JSON.stringify(r.body)); return r.body; };
const fails = (r: { status: number; body: any }, code: string) => assert.equal(r.body?.error?.code, code, JSON.stringify(r.body));
const coins = async (u: U) => (await by(u, 'GET', '/me/wallet')).body.purchasedCoins;
const shelf = async (u: U) => (await by(u, 'GET', '/recharge/options')).body.play;
const claim = (u: U, token: string, productId = PRODUCT) => by(u, 'POST', '/recharge/play', { productId, purchaseToken: token });
/** Somebody pays in the Play Store. */
const bought = (u: U, change: Partial<PlayPurchase> = {}) => {
  const token = `token-${randomUUID()}`;
  t.play.purchases.set(token, { productId: PRODUCT, state: 'purchased', accountId: u.userId, orderId: `GPA.${randomUUID()}`, quantity: 1, kind: 'paid', ...change });
  return token;
};
const spend = (u: U, amount: number) => t.db.tx((tx) => post(tx, { type: amount > 0 ? 'membership' : 'promotion', reference: `test:${randomUUID()}`, entries: [{ user: u.userId, account: 'purchased_coins', amount: -amount }, { account: 'sys_coins_spent', amount }] }));
const jobs = () => t.app.get(MoneyJobs).run();
const healthy = async () => assert.equal((await as(boss, 'GET', '/finance/reconciliation')).body.healthy, true);

before(async () => { t = await setup(); boss = await newAdmin(t, ['super_admin']); finance = await newAdmin(t, ['finance_admin']); });
beforeEach(async () => { await t.app.get(Limiter).redis.flushdb(); await t.owner.query('UPDATE admin_sessions SET confirmed_at = now()'); });
after(() => t.close());

test('Google Play stays closed until it is connected, turned on and purchases are open', async () => {
  const u = await newUser(t), on = () => as(finance, 'PUT', '/recharge/methods/google_play', { enabled: true, instructions: '' });
  fails(await on(), 'not_connected');
  fails(await claim(u, bought(u)), 'payments_off');
  t.play.enabled = true;
  assert.equal((await on()).status, 204);
  assert.equal(await shelf(u), null, 'purchases are still closed');
  ok(await as(boss, 'PUT', '/settings/money', { changes: { payments_enabled: true }, reason: 'test of the settings' }));
  const o = ok(await by(u, 'GET', '/recharge/options'));
  assert.deepEqual([o.play, o.methods], [{ accountId: u.userId }, []], 'never listed among the ways to pay by hand');
  const all = ok(await as(finance, 'GET', '/recharge/packages')), change = (p: any) => ({ name: p.name, coins: p.coins, bonusCoins: p.bonusCoins, pricePaisa: p.pricePaisa, playProductId: PRODUCT });
  pack = all.find((p: any) => p.coins === 1_000_000);
  assert.equal((await as(finance, 'PUT', `/recharge/packages/${pack.id}`, { ...change(pack), playProductId: 'Coins 1M' })).status, 400);
  ok(await as(finance, 'PUT', `/recharge/packages/${pack.id}`, change(pack)));
  const other = all.find((p: any) => p.id !== pack.id);
  fails(await as(finance, 'PUT', `/recharge/packages/${other.id}`, change(other)), 'product_used');
});

test('a purchase adds its coins once, whatever is sent again', async () => {
  const u = await newUser(t), thief = await newUser(t), token = bought(u);
  fails(await claim(thief, token), 'other_account');
  const r = await Promise.all([claim(u, token), claim(u, token), claim(u, token)]);
  assert.equal(new Set(r.map((x) => ok(x).orderId)).size, 1);
  assert.equal(await coins(u), 1_000_000);
  assert.ok(t.play.consumed.includes(token));
  fails(await claim(thief, token), 'other_account');
  const o = ok(await by(u, 'GET', `/recharge/orders/${r[0].body.orderId}`));
  assert.deepEqual([o.status, o.method, o.reference], ['paid', 'google_play', t.play.purchases.get(token)!.orderId]);
  assert.equal((await as(finance, 'GET', `/recharge/orders?q=${encodeURIComponent(o.reference)}`)).body.total, 1, 'found by the Google order number');
  assert.equal((await t.owner.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1`, [u.userId])).rows[0].n, 1);
  fails(await as(finance, 'POST', `/recharge/orders/${o.id}/refund`, { reason: 'customer asked', refundReference: 'RF100001' }), 'refund_at_google');
  await healthy();
});

test('nothing is added for unpaid, unknown, foreign or test purchases', async () => {
  const u = await newUser(t);
  const cases: [string, string][] = [[`token-${randomUUID()}`, 'purchase_invalid'], [bought(u, { state: 'cancelled' }), 'purchase_invalid'], [bought(u, { accountId: undefined }), 'other_account'],
    [bought(u, { kind: 'test' }), 'purchase_invalid'], [bought(u, { kind: 'other' }), 'purchase_invalid']];
  for (const [token, code] of cases) { fails(await claim(u, token), code); assert.ok(!t.play.consumed.includes(token)); }
  fails(await claim(u, bought(u), 'coins_other'), 'purchase_invalid');
  const later = bought(u, { state: 'pending' });
  assert.deepEqual(ok(await claim(u, later)), { status: 'pending', orderId: null });
  assert.equal(await coins(u), 0);
  t.play.purchases.get(later)!.state = 'purchased';
  assert.equal(ok(await claim(u, later)).status, 'paid');
  assert.equal(await coins(u), 1_000_000);
});

test('when Google cannot be reached nothing is lost', async () => {
  const u = await newUser(t), token = bought(u);
  t.play.down = true;
  fails(await claim(u, token), 'play_unavailable');
  t.play.down = false;
  const consume = t.play.consume;
  t.play.consume = async () => { throw new Error('unreachable'); };
  assert.equal(ok(await claim(u, token)).status, 'paid');
  t.play.consume = consume;
  await jobs();
  assert.ok(t.play.consumed.includes(token), 'confirmed later by itself');
  assert.equal(await coins(u), 1_000_000);
});

test('a paid purchase counts even after purchases were closed', async () => {
  const u = await newUser(t), token = bought(u, { quantity: 2 });
  ok(await as(boss, 'PUT', '/settings/money', { changes: { payments_enabled: false }, reason: 'test of the settings' }));
  assert.equal(ok(await claim(u, token)).status, 'paid');
  assert.equal(await coins(u), 2_000_000);
  ok(await as(boss, 'PUT', '/settings/money', { changes: { payments_enabled: true }, reason: 'test of the settings' }));
});

test('a refund at Google takes the coins back, now or when they arrive', async () => {
  const kept = await newUser(t), spent = await newUser(t), a = bought(kept), b = bought(spent);
  ok(await claim(kept, a));
  const { orderId } = ok(await claim(spent, b));
  await spend(spent, 700_000);
  t.play.refunded = [a, b, 'token-of-somebody-else'];
  await Promise.all([jobs(), jobs()]);
  await jobs();
  assert.deepEqual([await coins(kept), await coins(spent)], [0, 0]);
  const order = async () => ok(await as(finance, 'GET', `/recharge/orders/${orderId}`));
  assert.deepEqual([(await order()).status, (await order()).refundShortfall], ['refunded', 700_000]);
  assert.ok(await shelf(kept));
  assert.equal(await shelf(spent), null, 'closed while coins are owed');
  await spend(spent, -1_000_000);
  await jobs();
  assert.deepEqual([await coins(spent), (await order()).refundShortfall], [300_000, 0]);
  assert.ok(await shelf(spent));
  fails(await claim(await newUser(t), a), 'other_account');
  assert.equal(await coins(kept), 0, 'the same purchase never pays twice');
  ok(await claim(kept, a));
  assert.equal(await coins(kept), 0);
  await healthy();
});

test('a refund when every coin is already gone', async () => {
  const u = await newUser(t), token = bought(u), { orderId } = ok(await claim(u, token));
  await spend(u, 1_000_000);
  t.play.refunded = [token];
  await jobs();
  const o = ok(await as(finance, 'GET', `/recharge/orders/${orderId}`));
  assert.deepEqual([o.status, o.refundShortfall, o.refundTransactionId], ['refunded', 1_000_000, null]);
  await healthy();
});

test('the requests to Google and the reading of its answers', async () => {
  const calls: string[] = [], answers: [number, object][] = [], real = globalThis.fetch, store = new GooglePlay({ GOOGLE_PLAY_PACKAGE: 'com.example' } as never);
  assert.equal(store.enabled, false);
  (store as any).access = { token: async () => 'T', forget() {} };
  globalThis.fetch = (async (url: string, o: RequestInit) => { calls.push(`${o.method} ${String(url).split('/v3/')[1]}`); const [status, body] = answers.shift()!; return new Response(JSON.stringify(body), { status }); }) as typeof fetch;
  try {
    answers.push([200, { purchaseState: 0, obfuscatedExternalAccountId: 'me', orderId: 'GPA.1' }], [200, { purchaseState: 0, purchaseType: 0 }], [200, { purchaseState: 2, purchaseType: 1, quantity: 3 }], [200, {}], [404, {}], [500, {}]);
    assert.deepEqual(await store.purchase('p', 'a/b'), { state: 'purchased', accountId: 'me', orderId: 'GPA.1', quantity: 1, kind: 'paid' });
    assert.equal(calls[0], 'GET applications/com.example/purchases/products/p/tokens/a%2Fb');
    assert.equal((await store.purchase('p', 'x'))!.kind, 'test');
    assert.deepEqual([await store.purchase('p', 'x')].map((p) => [p!.state, p!.kind, p!.quantity]), [['pending', 'other', 3]]);
    assert.equal((await store.purchase('p', 'x'))!.state, 'cancelled', 'an answer without a state is not a payment');
    assert.equal(await store.purchase('p', 'x'), null);
    await assert.rejects(store.purchase('p', 'x'));
    calls.length = 0;
    answers.push([200, {}]);
    await store.consume('p', 'x');
    answers.push([400, {}], [200, { consumptionState: 1 }]); await store.consume('p', 'x');
    answers.push([400, {}], [200, { consumptionState: 0 }]); await assert.rejects(store.consume('p', 'x'));
    assert.equal(calls[0], 'POST applications/com.example/purchases/products/p/tokens/x:consume');
    answers.push([200, { voidedPurchases: [{ purchaseToken: 'a' }], tokenPagination: { nextPageToken: 'n=' } }], [200, {}]);
    assert.deepEqual(await store.voided(), ['a']);
    assert.match(calls.at(-1)!, /voidedpurchases\?type=0&maxResults=1000&token=n%3D$/);
  } finally { globalThis.fetch = real; }
});
