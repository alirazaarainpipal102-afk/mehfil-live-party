import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import { post } from '../src/ledger/ledger.js';
import { Limiter } from '../src/common/limiter.js';
import { MoneyJobs } from '../src/money/settings.js';
import { http, newAdmin, newUser, setup, type T } from './helpers.js';

let t: T;
type A = Awaited<ReturnType<typeof newAdmin>>;
type U = Awaited<ReturnType<typeof newUser>> & { publicId: number };
let boss: A, finance: A, finance2: A, sellerAdmin: A, support: A;
const as = (a: A, method: string, url: string, body?: object) => http(t.app, method, `/v1/admin${url}`, { cookie: a.cookie, body });
const by = (u: U, method: string, url: string, body?: object) => http(t.app, method, `/v1${url}`, { token: u.accessToken, body });
const rid = () => randomUUID();
const user = async (): Promise<U> => { const u = await newUser(t); return { ...u, publicId: (await http(t.app, 'GET', '/v1/me', { token: u.accessToken })).body.publicId }; };
const wallet = async (u: U) => (await by(u, 'GET', '/me/wallet')).body;
const ok = (r: { status: number; body: any }) => { assert.ok(r.status < 300, JSON.stringify(r.body)); return r.body; };
const fails = (r: { status: number; body: any }, code: string) => assert.equal(r.body?.error?.code, code, JSON.stringify(r.body));
const PNG = (n = 1) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, n)]);
const upload = async (headers: Record<string, string>, url: string, bytes: Buffer, type = 'image/png') => {
  const r = await t.app.inject({ method: 'POST', url: `/v1${url}`, payload: bytes, headers: { 'content-type': type, ...headers } });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};
const receipt = (u: U, bytes = PNG()) => upload({ authorization: `Bearer ${u.accessToken}` }, '/files/receipt', bytes);
const earn = (u: U, amount: number) => t.db.tx((tx) => post(tx, { type: 'host_reward', reference: `test:${rid()}`, entries: [{ user: u.userId, account: 'eligible_earnings', amount }, { account: 'sys_earnings_issued', amount: -amount }] }));
const healthy = async () => assert.equal((await as(boss, 'GET', '/finance/reconciliation')).body.healthy, true);
const set = (changes: object) => as(boss, 'PUT', '/settings/money', { changes, reason: 'test of the settings' });

let packs: any[];
before(async () => {
  t = await setup();
  boss = await newAdmin(t, ['super_admin']); finance = await newAdmin(t, ['finance_admin']); finance2 = await newAdmin(t, ['finance_admin']); sellerAdmin = await newAdmin(t, ['seller_admin']); support = await newAdmin(t, ['support_admin']);
  packs = ok(await as(finance, 'GET', '/recharge/packages'));
});
beforeEach(async () => { await t.app.get(Limiter).redis.flushdb(); await t.owner.query('UPDATE admin_sessions SET confirmed_at = now()'); });
after(() => t.close());

const order = async (u: U, pack = packs[0].id) => ok(await by(u, 'POST', '/recharge/orders', { packageId: pack, requestId: rid() }));
const pay = (u: U, id: string, reference: string, extra: object = {}) => by(u, 'POST', `/recharge/orders/${id}/payment`, { method: 'easypaisa', reference, ...extra });
const approve = (a: A, id: string, reference: string, receivedPaisa: number) => as(a, 'POST', `/recharge/orders/${id}/approve`, { reference, receivedPaisa, note: 'seen in statement' });

test('money features are off until a super admin opens them', async () => {
  const u = await user();
  assert.deepEqual((await by(u, 'GET', '/recharge/options')).body, { enabled: false, packages: [], methods: [], play: null });
  fails(await by(u, 'POST', '/recharge/orders', { packageId: packs[0].id, requestId: rid() }), 'payments_off');
  fails(await by(u, 'POST', '/withdrawals', { channel: 'official', earnings: 2_000_000, payoutMethod: 'easypaisa', payoutAccount: '03001234567', payoutName: 'Test Name', requestId: rid() }), 'withdrawals_off');
  assert.equal((await as(finance, 'PUT', '/settings/money', { changes: { payments_enabled: true }, reason: 'please open' })).status, 403);
  fails(await set({ payments_enabled: true }), 'no_payment_method');
  assert.equal((await set({ earnings_per_usd: 1 })).status, 400, 'the official rate is not editable');
  const method = (key: string, body: object) => as(finance, 'PUT', `/recharge/methods/${key}`, body);
  fails(await method('google_play', { enabled: true, instructions: 'Pay with Google Play' }), 'not_connected');
  fails(await method('easypaisa', { enabled: true, instructions: '' }), 'instructions_required');
  assert.equal((await method('easypaisa', { enabled: true, instructions: 'Send to 0300 0000000 (Test Account)' })).status, 204);
  const s = ok(await set({ payments_enabled: true, withdrawals_enabled: true, seller_trading_enabled: true }));
  assert.deepEqual([s.payments_enabled, s.earnings_per_usd, s.min_withdrawal_earnings], [true, 2_000_000, 2_000_000]);
  const log = (await as(boss, 'GET', '/audit?targetId=money')).body;
  assert.equal(log[0].action, 'settings.money_changed');
});

test('packages: official rate, editing keeps old orders, and slips of the keyboard are refused', async () => {
  assert.deepEqual([packs[0].coins, packs[0].pricePaisa], [1_000_000, 30_000]);
  const base = { name: 'Eid offer', coins: 1_000_000, bonusCoins: 100_000, pricePaisa: 30_000 };
  assert.equal((await as(finance, 'POST', '/recharge/packages', { ...base, pricePaisa: 300 })).body.error.code, 'price_too_low', 'rupees typed as paisa');
  assert.equal((await as(support, 'POST', '/recharge/packages', base)).status, 403);
  const p = ok(await as(finance, 'POST', '/recharge/packages', base));
  const u = await user(), o = await order(u, p.id);
  ok(await as(finance, 'PUT', `/recharge/packages/${p.id}`, { ...base, pricePaisa: 60_000, bonusCoins: 0 }));
  assert.deepEqual([(await by(u, 'GET', `/recharge/orders/${o.id}`)).body.pricePaisa, o.bonusCoins], [30_000, 100_000]);
  ok(await as(finance, 'PUT', `/recharge/packages/${p.id}`, { ...base, availableUntil: '2020-01-01T00:00:00Z' }));
  fails(await by(u, 'POST', '/recharge/orders', { packageId: p.id, requestId: rid() }), 'not_found');
  assert.equal((await as(finance, 'DELETE', `/recharge/packages/${p.id}`)).status, 204);
  assert.equal((await by(u, 'GET', `/recharge/orders/${o.id}`)).body.coins, 1_000_000, 'the order survives');
});

test('coins arrive only after approval, exactly once', async () => {
  const u = await user(), other = await user(), body = { packageId: packs[0].id, requestId: rid() };
  const [a, b] = await Promise.all([by(u, 'POST', '/recharge/orders', body), by(u, 'POST', '/recharge/orders', body)]);
  assert.equal(ok(a).id, ok(b).id, 'a repeated tap makes one order');
  const id = a.body.id, file = ok(await receipt(u));
  fails(await approve(finance, id, 'EP100001', 30_000), 'not_waiting');
  fails(await pay(other, id, 'EP100001'), 'not_found');
  fails(await pay(u, id, 'EP100001', { receiptFileId: ok(await receipt(other)).id }), 'not_found');
  assert.equal(ok(await pay(u, id, 'ep 100-001', { receiptFileId: file.id })).status, 'under_review');
  assert.equal((await wallet(u)).purchasedCoins, 0);
  fails(await approve(finance, id, 'EP100002', 30_000), 'reference_mismatch');
  fails(await approve(finance, id, 'EP100001', 29_999), 'amount_too_low');
  assert.equal((await approve(support, id, 'EP100001', 30_000)).status, 403);
  const r = await Promise.all([approve(finance, id, 'EP100001', 30_000), approve(finance2, id, 'EP100001', 30_000), approve(boss, id, 'EP100001', 30_000)]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409]);
  assert.equal((await wallet(u)).purchasedCoins, 1_000_000);
  assert.equal((await t.owner.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND kind = 'recharge'`, [u.userId])).rows[0].n, 1);

  // The same payment cannot buy again, for anyone, even when both were submitted before either was approved.
  const second = await order(other), third = await order(other);
  fails(await pay(other, second.id, 'EP100001'), 'reference_used');
  ok(await pay(other, second.id, 'EP100009')); ok(await pay(u, (await order(u)).id, 'EP100009'));
  ok(await pay(other, third.id, 'EP100010', { receiptFileId: ok(await receipt(other)).id }));
  ok(await approve(finance, second.id, 'EP100009', 30_000));
  const twin = (await as(finance, 'GET', '/recharge/orders?status=under_review&q=EP100009')).body;
  assert.equal(twin.total, 1);
  assert.deepEqual((await as(finance, 'GET', `/recharge/orders/${twin.rows[0].id}`)).body.payments[0].sameReference, [second.id]);
  fails(await approve(finance, twin.rows[0].id, 'EP100009', 30_000), 'reference_used');
  assert.deepEqual((await as(finance, 'GET', `/recharge/orders/${third.id}`)).body.payments[0].samePicture, [id], 'the same screenshot is pointed out');
  ok(await as(finance, 'POST', `/recharge/orders/${third.id}/reject`, { reason: 'Payment not found' }));
  assert.equal((await by(other, 'GET', `/recharge/orders/${third.id}`)).body.rejectionReason, 'Payment not found');
  await healthy();
});

test('a large recharge needs two administrators, also when it is split', async () => {
  const u = await user(), big = packs.find((p) => p.coins === 50_000_000), o = await order(u, big.id);
  ok(await pay(u, o.id, 'EP200001'));
  assert.equal(ok(await approve(finance, o.id, 'EP200001', 1_500_000)).status, 'needs_second_approval');
  assert.equal((await wallet(u)).purchasedCoins, 0);
  fails(await approve(finance, o.id, 'EP200001', 1_500_000), 'own_request');
  assert.equal(ok(await approve(finance2, o.id, 'EP200001', 1_500_000)).status, 'paid');
  const small = await order(u);
  ok(await pay(u, small.id, 'EP200002'));
  assert.equal(ok(await approve(finance, small.id, 'EP200002', 30_000)).status, 'needs_second_approval', 'the day total counts');
});

test('refunds take the coins back, and fail when they were spent', async () => {
  const u = await user(), o = await order(u);
  ok(await pay(u, o.id, 'EP300001')); ok(await approve(finance, o.id, 'EP300001', 30_000));
  const refund = () => as(finance, 'POST', `/recharge/orders/${o.id}/refund`, { reason: 'customer asked for it', refundReference: 'RF300001' });
  const spend = (amount: number) => t.db.tx((tx) => post(tx, { type: 'membership', reference: `test:${rid()}`, entries: [{ user: u.userId, account: 'purchased_coins', amount: -amount }, { account: 'sys_coins_spent', amount }] }));
  await spend(1);
  fails(await refund(), 'insufficient_balance');
  await spend(-1);
  const r = await Promise.all([refund(), refund()]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await wallet(u)).purchasedCoins, 0);
  const again = await order(u);
  fails(await pay(u, again.id, 'EP300001'), 'reference_used');
  await healthy();
});

test('receipts: real pictures only, private, and cleaned up', async () => {
  const u = await user(), other = await user(), id = ok(await receipt(u)).id;
  const token = { authorization: `Bearer ${u.accessToken}` };
  assert.equal((await upload(token, '/files/receipt', Buffer.from('<html><script>alert(1)</script></html>'))).body.error.code, 'not_an_image');
  assert.equal((await upload(token, '/files/receipt', Buffer.concat([PNG(), Buffer.alloc(2 * 1024 * 1024)]))).status, 413);
  assert.equal((await upload({}, '/files/receipt', PNG())).status, 401);
  assert.equal((await by(other, 'GET', `/files/${id}`)).status, 404);
  const get = (url: string, headers: Record<string, string>) => t.app.inject({ method: 'GET', url, headers });
  const mine = await get(`/v1/files/${id}`, token);
  assert.deepEqual([mine.statusCode, mine.headers['content-type'], mine.headers['cache-control'], mine.rawPayload.equals(PNG())], [200, 'image/png', 'private, no-store', true]);
  assert.equal((await get(`/v1/admin/files/${id}`, { cookie: finance.cookie })).statusCode, 200);
  assert.equal((await get(`/v1/admin/files/${id}`, { cookie: sellerAdmin.cookie })).statusCode, 404, 'needs the recharge permission');
  const used = ok(await receipt(u, PNG(2))).id, o = await order(u), old = await order(u);
  ok(await pay(u, o.id, 'EP400001', { receiptFileId: used }));
  await t.owner.query(`UPDATE private_files SET created_at = now() - interval '2 days'`);
  await t.owner.query(`UPDATE recharge_orders SET expires_at = now() - interval '1 minute' WHERE id = $1`, [old.id]);
  fails(await pay(u, old.id, 'EP400002'), 'expired');
  await t.app.get(MoneyJobs).run();
  assert.equal((await get(`/v1/files/${id}`, token)).statusCode, 404);
  assert.equal((await get(`/v1/files/${used}`, token)).statusCode, 200);
  assert.equal((await by(u, 'GET', `/recharge/orders/${old.id}`)).body.status, 'expired');
});

const ask = (u: U, earnings: number, extra: object = {}) => by(u, 'POST', '/withdrawals', { channel: 'official', earnings, payoutMethod: 'easypaisa', payoutAccount: '0300-1234567', payoutName: 'Test Name', requestId: rid(), ...extra });
const act = (a: A, id: string, action: string, extra: object = {}) => as(a, 'POST', `/withdrawals/${id}/action`, { action, ...extra });
const PAID = { paidPaisa: 28_000, note: 'sent from office' };

test('withdrawals: limits, reservation, and only one at a time', async () => {
  const u = await user();
  await earn(u, 6_000_000);
  fails(await ask(u, 1_999_999), 'below_minimum');
  fails(await ask(u, 2_000_001), 'not_whole_cents');
  fails(await ask(u, 8_000_000), 'insufficient_balance');
  assert.equal((await ask(u, 2_000_000, { payoutAccount: '12345' })).status, 400);
  assert.equal((await ask(u, 2_000_000, { payoutMethod: 'bank_transfer', payoutAccount: 'PK00SCBL0000001123456702' })).status, 400, 'IBAN check digits');
  const r = await Promise.all(Array.from({ length: 6 }, () => ask(u, 2_000_000)));
  assert.equal(r.filter((x) => x.status === 201).length, 1);
  const w = r.find((x) => x.status === 201)!.body;
  assert.deepEqual([w.usdCents, w.payoutPaisa, w.status, w.payoutAccount], [100, 28_000, 'pending', '03001234567']);
  let b = await wallet(u);
  assert.deepEqual([b.eligibleEarnings, b.reservedForWithdrawal], [4_000_000, 2_000_000]);
  fails(await ask(u, 2_000_000), 'withdrawal_open');
  fails(await by(await user(), 'POST', `/withdrawals/${w.id}/cancel`), 'not_found');
  const c = await Promise.all([by(u, 'POST', `/withdrawals/${w.id}/cancel`), by(u, 'POST', `/withdrawals/${w.id}/cancel`), act(finance, w.id, 'reject', { reason: 'both at once' })]);
  assert.equal(c.filter((x) => x.status === 200).length, 1);
  b = await wallet(u);
  assert.deepEqual([b.eligibleEarnings, b.reservedForWithdrawal], [6_000_000, 0]);
  await healthy();
});

test('Purchased Coins can never be withdrawn', async () => {
  const u = await user(), o = await order(u);
  ok(await pay(u, o.id, 'EP500001')); ok(await approve(finance, o.id, 'EP500001', 30_000));
  fails(await ask(u, 2_000_000), 'insufficient_balance');
});

test('official withdrawal from request to payment', async () => {
  const u = await user();
  await earn(u, 4_000_000);
  const w = ok(await ask(u, 2_000_000, { payoutMethod: 'bank_transfer', payoutAccount: 'PK36 SCBL 0000 0011 2345 6702' }));
  assert.equal((await act(support, w.id, 'review')).status, 403);
  fails(await act(finance, w.id, 'complete', { ...PAID, paymentReference: 'PAY600001' }), 'wrong_status');
  for (const [a, s] of [['review', 'under_review'], ['approve', 'approved'], ['process', 'processing']]) assert.equal(ok(await act(finance, w.id, a)).status, s);
  fails(await by(u, 'POST', `/withdrawals/${w.id}/cancel`), 'too_late');
  fails(await by(u, 'POST', `/withdrawals/${w.id}/confirm`), 'not_paid');
  fails(await act(finance, w.id, 'complete', { note: 'no details' }), 'payment_required');
  for (const paidPaisa of [27_999, 28_001]) fails(await act(finance, w.id, 'complete', { ...PAID, paidPaisa, paymentReference: 'PAY600001' }), 'wrong_amount');
  const proof = ok(await upload({ cookie: finance.cookie, 'x-mehfil-admin': '1' }, '/admin/files/payout-proof', PNG(6))).id;
  const done = await Promise.all([1, 2].map(() => act(finance, w.id, 'complete', { ...PAID, paymentReference: 'PAY600001', proofFileId: proof })));
  assert.deepEqual(done.map((x) => x.status).sort(), [200, 409]);
  const b = await wallet(u);
  assert.deepEqual([b.eligibleEarnings, b.reservedForWithdrawal], [2_000_000, 0]);
  assert.equal((await t.app.inject({ method: 'GET', url: `/v1/files/${proof}`, headers: { authorization: `Bearer ${u.accessToken}` } })).statusCode, 200, 'the user sees the proof');
  const d = (await as(finance, 'GET', `/withdrawals/${w.id}`)).body;
  assert.deepEqual(d.events.map((e: any) => e.to), ['pending', 'under_review', 'approved', 'processing', 'completed']);
  assert.deepEqual(d.sources, [{ type: 'host_reward', total: 4_000_000, entries: 1 }]);
  await assert.rejects(t.owner.query(`UPDATE withdrawals SET status = 'pending', settle_transaction_id = NULL WHERE id = $1`, [w.id]), /finished/);

  const next = ok(await ask(u, 2_000_000));
  for (const a of ['approve', 'process']) ok(await act(finance, next.id, a));
  fails(await act(finance, next.id, 'complete', { ...PAID, paymentReference: 'other1' + 'x', proofFileId: proof }), 'file_used');
  ok(await act(finance, next.id, 'reject', { reason: 'account number is wrong' }));
  assert.equal((await wallet(u)).eligibleEarnings, 2_000_000);
  await healthy();
});

test('$1 is PKR 280, and a new rate does not touch earlier requests', async () => {
  const u = await user(), v = await user();
  await earn(u, 5_000_000); await earn(v, 5_000_000);
  assert.equal((await by(u, 'GET', '/withdrawals/options')).body.paisaPerUsd, 28_000);
  const old = ok(await ask(u, 2_500_000));
  assert.equal((await by(u, 'GET', `/withdrawals/${old.id}`)).body.payoutPaisa, 35_000);
  assert.equal((await set({ paisa_per_usd: 280 })).status, 400, 'rupees typed as paisa');
  assert.equal((await as(finance, 'PUT', '/settings/money', { changes: { paisa_per_usd: 30_000 }, reason: 'new rate' })).status, 403);
  ok(await set({ paisa_per_usd: 30_000 }));
  const later = ok(await ask(v, 2_500_000));
  assert.equal((await by(v, 'GET', `/withdrawals/${later.id}`)).body.payoutPaisa, 37_500);
  assert.equal((await by(u, 'GET', `/withdrawals/${old.id}`)).body.payoutPaisa, 35_000);
  ok(await set({ paisa_per_usd: 28_000 }));
  for (const [x, w] of [[u, old], [v, later]] as const) ok(await by(x, 'POST', `/withdrawals/${w.id}/cancel`));
});

test('coin rates: app dearest, seller cheaper, wholesale cheapest, and no way to draw money in a circle', async () => {
  const s = ok(await as(boss, 'GET', '/settings/money'));
  assert.deepEqual([s.official_coins_per_1000_pkr, s.seller_coins_per_1000_pkr, s.wholesale_coins_per_1000_pkr], [3_333_333, 4_166_667, 4_583_333]);
  fails(await set({ official_coins_per_1000_pkr: 4_200_000 }), 'rates_out_of_order');
  fails(await set({ wholesale_coins_per_1000_pkr: 4_000_000 }), 'rates_out_of_order');
  fails(await set({ wholesale_coins_per_1000_pkr: 12_000_000 }), 'rates_lose_money');
  fails(await set({ paisa_per_usd: 100_000 }), 'rates_lose_money');
  assert.equal(ok(await as(boss, 'GET', '/settings/money')).paisa_per_usd, 28_000, 'a refused change leaves nothing behind');
  ok(await set({ official_coins_per_1000_pkr: 3_000_000 }));
  ok(await set({ official_coins_per_1000_pkr: 3_333_333 }));
  const seller = await newSeller();
  assert.equal((await by(seller, 'GET', '/seller')).body.coinsPer1000Pkr, 4_166_667);
});

test('a large withdrawal needs two administrators', async () => {
  const u = await user();
  await earn(u, 200_000_000);
  const w = ok(await ask(u, 200_000_000));
  ok(await act(finance, w.id, 'approve'));
  fails(await act(finance, w.id, 'process'), 'own_request');
  ok(await act(finance2, w.id, 'process'));
});

const PROFILE = { businessName: 'Test Coins', contact: '0300 1112223', commissionBps: 500, payoutCommissionBps: 200, dailySaleLimit: 3_000_000, canPayWithdrawals: true };
const newSeller = async (extra: object = {}) => {
  const u = await user(), s = ok(await as(sellerAdmin, 'POST', '/sellers', { userPublicId: u.publicId, reason: 'signed contract', ...PROFILE, ...extra }));
  return { ...u, code: s.code as string };
};
const stock = (a: A, u: U, paidCoins: number, paymentReference: string, extra: object = {}) => as(a, 'POST', `/sellers/${u.userId}/stock`, { direction: 'in', paidCoins, pricePaisa: (paidCoins * 3) / 100, paymentReference, reason: 'bought stock', requestId: rid(), ...extra });
const sell = (s: U, buyer: U, coins: number, requestId = rid()) => by(s, 'POST', '/seller/sales', { buyerPublicId: buyer.publicId, coins, pricePaisa: 30_000, requestId });

test('applying to be a seller', async () => {
  const u = await user();
  assert.equal((await by(u, 'GET', '/seller')).body.seller, null);
  ok(await by(u, 'POST', '/seller/apply', { businessName: 'My Coins', contact: '0300 9998887' }));
  fails(await sell(u, await user(), 1), 'not_a_seller');
  const decide = (action: string) => as(sellerAdmin, 'POST', `/sellers/${u.userId}/decision`, { action, reason: 'checked by phone' });
  fails(await decide('suspend'), 'wrong_status');
  ok(await decide('reject'));
  assert.equal((await by(u, 'GET', '/seller')).body.seller.decisionReason, 'checked by phone');
  ok(await by(u, 'POST', '/seller/apply', { businessName: 'My Coins 2', contact: '0300 9998887' }));
  ok(await decide('approve'));
  assert.match((await by(u, 'GET', '/seller')).body.seller.code, /^MS\d+$/);
  fails(await by(u, 'POST', '/seller/apply', { businessName: 'My Coins 3', contact: '0300 9998887' }), 'already_decided');
  const s = await newSeller();
  fails(await as(sellerAdmin, 'PUT', `/sellers/${s.userId}`, { reason: 'same code as other', ...PROFILE, sellerCode: (await by(u, 'GET', '/seller')).body.seller.code }), 'code_taken');
});

test('stock: commission is added, one payment buys once, large stock needs a second person', async () => {
  const s = await newSeller(), requestId = rid();
  assert.equal((await stock(finance, s, 2_000_000, 'ST700001')).status, 403);
  fails(await stock(sellerAdmin, s, 2_000_000, 'ST700001', { pricePaisa: 600 }), 'price_too_low');
  await Promise.all([1, 2].map(async () => ok(await stock(sellerAdmin, s, 2_000_000, 'ST700001', { requestId }))));
  assert.equal((await wallet(s)).sellerInventory, 2_100_000);
  fails(await stock(sellerAdmin, s, 2_000_000, 'st-700001'), 'reference_used');
  const big = ok(await stock(sellerAdmin, s, 20_000_000, 'ST700002'));
  assert.equal(big.status, 'needs_approval');
  assert.equal((await wallet(s)).sellerInventory, 2_100_000);
  const decide = (a: A) => as(a, 'POST', `/finance/approvals/${big.approvalId}`, { approve: true, note: 'payment seen' });
  assert.equal((await decide(sellerAdmin)).status, 403);
  const r = await Promise.all([decide(finance), decide(finance2)]);
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await wallet(s)).sellerInventory, 23_100_000);
  ok(await as(sellerAdmin, 'POST', `/sellers/${s.userId}/stock`, { direction: 'out', coins: 100_000, reason: 'returned stock', requestId: rid() }));
  assert.equal((await wallet(s)).purchasedCoins, 0, 'stock is not spendable');
  await healthy();
});

test('sales: no overselling, daily limit, disputes and reversal', async () => {
  const s = await newSeller(), b = await user();
  ok(await stock(sellerAdmin, s, 2_000_000, 'ST800001'));
  fails(await sell(s, s, 1000), 'not_found');
  assert.equal((await by(s, 'GET', `/seller/buyers/${b.publicId}`)).body.publicId, b.publicId);
  assert.equal((await by(b, 'GET', `/seller/buyers/${s.publicId}`)).status, 403, 'only sellers can look people up');
  const key = rid();
  const [x, y] = await Promise.all([sell(s, b, 500_000, key), sell(s, b, 500_000, key)]);
  assert.equal(ok(x).id, ok(y).id);
  const r = await Promise.all(Array.from({ length: 6 }, () => sell(s, b, 500_000)));
  assert.equal(r.filter((q) => q.status === 200).length, 3, '2.1 million of stock covers four sales');
  assert.deepEqual([(await wallet(s)).sellerInventory, (await wallet(b)).purchasedCoins], [100_000, 2_000_000]);
  ok(await stock(sellerAdmin, s, 2_000_000, 'ST800002'));
  fails(await sell(s, b, 1_000_001), 'daily_limit');

  const complain = () => by(b, 'POST', '/coin-sellers/complaints', { transactionId: x.body.id, description: 'I did not ask for this' });
  fails(await by(s, 'POST', '/coin-sellers/complaints', { transactionId: x.body.id, description: 'not my purchase' }), 'not_found');
  const c = ok(await complain());
  fails(await complain(), 'complaint_open');
  assert.equal((await by(b, 'GET', '/coin-sellers/purchases')).body.filter((p: any) => p.status === 'disputed').length, 1);
  const reverse = () => as(sellerAdmin, 'POST', `/sellers/complaints/${c.id}`, { outcome: 'reverse_sale', resolution: 'sent by mistake' });
  ok(await reverse());
  fails(await reverse(), 'already_decided');
  fails(await complain(), 'already_reversed');
  assert.equal((await wallet(b)).purchasedCoins, 1_500_000);
  const row = (await as(sellerAdmin, 'GET', '/sellers/report')).body.find((z: any) => z.id === s.userId);
  assert.deepEqual([row.coinsSold, row.sales, row.reversed, row.stockIn, row.commissionCoins, row.inventory, row.reconciled], [1_500_000, 3, 1, 4_200_000, 200_000, 2_700_000, true]);
  ok(await as(sellerAdmin, 'POST', `/sellers/${s.userId}/decision`, { action: 'suspend', reason: 'too many complaints' }));
  fails(await sell(s, b, 1000), 'not_a_seller');
  await healthy();
});

test('withdrawal through a seller, confirmation, and paying the seller back', async () => {
  const s = await newSeller(), u = await user();
  await earn(u, 10_000_000); await earn(s, 2_000_000);
  fails(await ask(s, 2_000_000, { channel: 'seller', sellerCode: s.code }), 'own_seller');
  fails(await ask(u, 2_000_000, { channel: 'seller', sellerCode: 'NOBODY' }), 'not_found');
  const w = ok(await ask(u, 4_000_000, { channel: 'seller', sellerCode: s.code }));
  const step = (who: U, name: string, body: object = {}, id = w.id) => by(who, 'POST', `/seller/withdrawals/${id}/${name}`, body);
  assert.equal((await by(s, 'GET', '/seller/withdrawals')).body[0].payoutAccount, null, 'hidden until accepted');
  fails(await step(await newSeller(), 'accept'), 'not_found');
  fails(await step(s, 'paid', { paymentReference: 'SP900001', paidPaisa: 56_000 }), 'wrong_status');
  assert.deepEqual([(await by(s, 'GET', '/seller/withdrawals')).body[0].canAccept, (await by(s, 'GET', '/seller')).body.stats.openWithdrawals], [true, 1], 'no approval needed');
  ok(await step(s, 'accept'));
  assert.equal((await by(s, 'GET', '/seller/withdrawals')).body[0].payoutAccount, '03001234567');
  fails(await by(u, 'POST', `/withdrawals/${w.id}/confirm`), 'not_paid');
  fails(await act(finance, w.id, 'complete', { note: 'nothing sent' }), 'not_paid');
  fails(await step(s, 'paid', { paymentReference: 'SP900001', paidPaisa: 50_000 }), 'wrong_amount');
  ok(await step(s, 'paid', { paymentReference: 'SP900001', paidPaisa: 56_000 }));
  fails(await step(s, 'decline', { reason: 'changed my mind' }), 'wrong_status');
  assert.equal((await by(s, 'GET', '/seller')).body.owed.usdCents, 0, 'nothing is owed before confirmation');
  const both = await Promise.all([by(u, 'POST', `/withdrawals/${w.id}/confirm`), act(finance, w.id, 'complete', { note: 'proof checked' })]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  assert.deepEqual((await by(s, 'GET', '/seller')).body.owed, { withdrawals: 1, usdCents: 200, commissionCents: 4, payoutPaisa: 57_120 });

  const settle = (expectedCents: number, a = finance) => as(a, 'POST', `/sellers/${s.userId}/settlements`, { expectedCents, paidPaisa: 57_120, paymentReference: 'SET900001', note: 'weekly payment' });
  assert.equal((await settle(204, sellerAdmin)).status, 403);
  fails(await settle(200), 'amount_changed');
  const paid = await Promise.all([settle(204), settle(204, finance2)]);
  assert.deepEqual(paid.map((x) => x.status).sort(), [201, 409]);
  assert.equal((await by(s, 'GET', '/seller/settlements')).body.length, 1);

  // Declined, and disputed: the user gets the earnings back and the false payment reference is freed.
  const d = ok(await ask(u, 2_000_000, { channel: 'seller', sellerCode: s.code }));
  ok(await step(s, 'decline', { reason: 'no cash today' }, d.id));
  const f = ok(await ask(u, 2_000_000, { channel: 'seller', sellerCode: s.code }));
  ok(await act(finance, f.id, 'review'));
  fails(await step(s, 'accept', {}, f.id), 'needs_approval');
  ok(await act(finance, f.id, 'approve')); ok(await step(s, 'accept', {}, f.id)); ok(await step(s, 'paid', { paymentReference: 'SP900002', paidPaisa: 28_000 }, f.id));
  ok(await by(u, 'POST', '/coin-sellers/complaints', { withdrawalId: f.id, description: 'no money came' }));
  ok(await act(finance, f.id, 'reject', { reason: 'payment not found' }));
  assert.deepEqual([(await wallet(u)).eligibleEarnings, (await wallet(u)).reservedForWithdrawal], [6_000_000, 0]);
  assert.equal((await t.owner.query('SELECT payment_reference FROM withdrawals WHERE id = $1', [f.id])).rows[0].payment_reference, null);
  await healthy();
});

test('a seller pays a withdrawal in coins from their own stock, at once', async () => {
  const s = await newSeller(), u = await user(), want = { channel: 'seller', sellerCode: s.code, payoutMethod: 'coins', payoutAccount: undefined, payoutName: undefined };
  await earn(u, 6_000_000);
  assert.equal((await ask(u, 2_000_000, { ...want, channel: 'official', sellerCode: undefined })).status, 400, 'the office pays money only');
  ok(await set({ seller_trading_enabled: false }));
  fails(await ask(u, 2_000_000, want), 'trading_off');
  ok(await set({ seller_trading_enabled: true }));
  const w = ok(await ask(u, 2_000_000, want)), accept = () => by(s, 'POST', `/seller/withdrawals/${w.id}/accept`);
  assert.deepEqual([w.payoutCoins, w.payoutPaisa], [1_166_666, 28_000], 'PKR 280 at the seller rate');
  fails(await accept(), 'insufficient_balance');
  assert.deepEqual([(await wallet(u)).reservedForWithdrawal, (await wallet(u)).purchasedCoins], [2_000_000, 0], 'nothing moved');
  ok(await stock(sellerAdmin, s, 2_000_000, 'ST810001'));
  const had = (await wallet(s)).sellerInventory, both = await Promise.all([accept(), accept()]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  assert.deepEqual([had - (await wallet(s)).sellerInventory, (await wallet(u)).purchasedCoins, (await wallet(u)).eligibleEarnings, (await wallet(u)).reservedForWithdrawal], [1_166_666, 1_166_666, 4_000_000, 0]);
  assert.equal((await by(u, 'GET', `/withdrawals/${w.id}`)).body.status, 'completed');
  assert.equal((await by(s, 'GET', '/seller')).body.owed.usdCents, 100, 'the office owes the seller the same as for money');
  assert.equal((await as(sellerAdmin, 'GET', '/sellers/report')).body.find((z: any) => z.id === s.userId).reconciled, true);
  await healthy();
});

test('settling a large seller withdrawal needs a second administrator', async () => {
  const s = await newSeller(), u = await user();
  await earn(u, 200_000_000);
  const w = ok(await ask(u, 200_000_000, { channel: 'seller', sellerCode: s.code })), accept = () => by(s, 'POST', `/seller/withdrawals/${w.id}/accept`);
  ok(await accept());
  ok(await by(s, 'POST', `/seller/withdrawals/${w.id}/paid`, { paymentReference: 'SP950001', paidPaisa: 2_800_000 }));
  ok(await by(u, 'POST', `/withdrawals/${w.id}/confirm`));
  const settle = (a: A) => as(a, 'POST', `/sellers/${s.userId}/settlements`, { expectedCents: 10_200, paidPaisa: 2_856_000, paymentReference: 'SET950001', note: 'large payment' });
  fails(await settle(finance), 'needs_approval');
  ok(await act(finance, w.id, 'approve'));
  fails(await act(finance2, w.id, 'approve'), 'wrong_status');
  fails(await settle(finance), 'own_request');
  ok(await settle(finance2));
});

test('accounts with unfinished money cannot be deleted', async () => {
  const u = await user(), o = await order(u);
  ok(await pay(u, o.id, 'EP990001'));
  fails(await by(u, 'DELETE', '/me'), 'recharge_open');
  const s = await newSeller(), w = await user();
  await earn(w, 2_000_000);
  ok(await ask(w, 2_000_000, { channel: 'seller', sellerCode: s.code }));
  fails(await by(s, 'DELETE', '/me'), 'seller_open');
  fails(await by(w, 'DELETE', '/me'), 'withdrawal_open');
});

test('reports export what the lists show, and the export is logged', async () => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  for (const [url, target] of [['/recharge/orders', 'recharge'], ['/withdrawals', 'withdrawals']]) {
    const list = (await as(finance, 'GET', `${url}?from=${today}&to=${today}&limit=100`)).body, rows = ok(await as(finance, 'GET', `${url}/export?from=${today}&to=${today}`));
    assert.ok(rows.length > 3 && rows.length === list.total);
    assert.equal((await as(finance, 'GET', `${url}?to=2020-01-01`)).body.total, 0);
    assert.equal((await as(sellerAdmin, 'GET', `${url}/export`)).status, 403);
    assert.equal((await as(boss, 'GET', `/audit?targetId=${target}`)).body.length, 1);
  }
  const log = (await as(boss, 'GET', `/dashboard?from=${today}&to=${today}`)).body.finance;
  assert.ok(log.period.rechargePaisa > 0 && log.now.pendingWithdrawals > 0);
});
