import { beforeAll, describe, expect, it } from 'vitest';
import { as, db, defaults, denied, fns, get, reconciles, rid, room, settings, user } from './helpers.js';
import { jazzCashHash, settleOrder, verifyJazzCash } from '../../src/payments.js';
import { buildSalaries } from '../../src/groups.js';

let admin: string;
beforeAll(async () => {
  await settings(); admin = await user({ role: 'admin' });
  await as(admin)('adminCatalog', { op: 'seed' });
});

describe('gifts', () => {
  it('debits, credits, ranks, and is exactly-once under parallel retries', async () => {
    const host = await user(), fan = await user({ coins: 10_000_000 });
    const roomId = await room(host); await as(fan)('joinRoom', { roomId });
    const req = { roomId, giftId: 'crown', count: 2, receivers: [host], requestId: rid() };
    const res = await Promise.all([1, 2, 3, 4].map(() => as(fan)('sendGift', req)));
    expect(res.every((r) => r.total === 1_000_000 && r.balance === 9_000_000)).toBe(true);
    expect((await reconciles(fan, { coins: 10_000_000 })).totalSpent).toBe(1_000_000);
    expect((await reconciles(host)).diamonds).toBe(500_000);
    expect((await db.collection(`rooms/${roomId}/messages`).where('type', '==', 'gift').get()).size).toBe(1);
    expect((await get(`rooms/${roomId}`)).exp).toBeGreaterThanOrEqual(1000);
    expect((await get(`users/${fan}`)).level).toBeGreaterThan(1);
  });
  it('never overspends when different gifts race', async () => {
    const host = await user(), fan = await user({ coins: 1_200_000 });
    const roomId = await room(host); await as(fan)('joinRoom', { roomId });
    const r = await Promise.allSettled([1, 2, 3, 4, 5].map(() => as(fan)('sendGift', { roomId, giftId: 'crown', count: 1, receivers: [host], requestId: rid() })));
    expect(r.filter((x) => x.status === 'fulfilled').length).toBe(2);
    expect((await reconciles(fan, { coins: 1_200_000 })).coins).toBe(200_000);
  });
  it('blocks self gifts, absent receivers, bad counts and outsiders', async () => {
    const host = await user({ coins: 1e7 }), other = await user({ coins: 1e7 }), roomId = await room(host);
    const g = (o: object) => ({ roomId, giftId: 'rose', count: 1, receivers: [other], requestId: rid(), ...o });
    await denied(as(host)('sendGift', g({ receivers: [host] })), /yourself/);
    await denied(as(host)('sendGift', g({})), /left the room/);
    await denied(as(host)('sendGift', g({ count: -5 })), /count/);
    await denied(as(host)('sendGift', g({ count: 1.5 })), /count/);
    await denied(as(other)('sendGift', g({ receivers: [host] })), /Join the room/);
  });
  it('pays agency commission only for approved agencies', async () => {
    const boss = await user(), host = await user(), fan = await user({ coins: 1e7 });
    await as(boss)('registerAgency', { name: 'Star Agency', contact: '03001234567', cnicLast4: '1234' });
    const code = (await get(`agencies/${boss}`)).code;
    await denied(as(host)('applyHost', { talent: 'Singing', agencyCode: code, adult: true }), /not found/);
    await as(admin)('adminReview', { kind: 'agency', docId: boss, approve: true });
    await as(host)('applyHost', { talent: 'Singing', agencyCode: code, adult: true });
    await as(admin)('adminReview', { kind: 'host', docId: host, approve: true });
    const roomId = await room(host); await as(fan)('joinRoom', { roomId });
    await as(fan)('sendGift', { roomId, giftId: 'car', count: 1, receivers: [host], requestId: rid() });
    expect((await reconciles(boss)).diamonds).toBe(50_000);
    expect((await get(`agencies/${boss}`)).hostCount).toBe(1);
  });
});

describe('withdrawals', () => {
  const on = { withdrawals: { ...defaults.withdrawals, enabled: true, minDiamonds: 1000 } };
  const form = (o = {}) => ({ diamonds: 2_000_000, method: 'easypaisa', accountName: 'Ali Khan', accountNumber: `03${Math.floor(1e8 + Math.random() * 8e8)}`, requestId: rid(), ...o });
  it('is off by default', async () => { const u = await user({ diamonds: 1e8 }); await denied(as(u)('requestWithdrawal', form({ diamonds: 2e7 })), /not open/); });
  it('full path: seller -> admin -> paid, with settlement to the seller', async () => {
    await settings(on);
    const u = await user({ diamonds: 5_000_000 }), seller = await user();
    await as(seller)('applySeller', { whatsapp: '+923001234567', city: 'Lahore' });
    await as(admin)('adminReview', { kind: 'seller', docId: seller, approve: true });
    const { withdrawalId } = await as(u)('requestWithdrawal', form({ sellerId: seller }));
    expect(await get(`wallets/${u}`)).toMatchObject({ diamonds: 3_000_000, heldDiamonds: 2_000_000 });
    expect((await get(`withdrawal_requests/${withdrawalId}`)).paisa).toBe(28_000);
    await denied(as(u)('requestWithdrawal', form()), /open withdrawal/);
    const act = (who: string, op: string, o = {}) => as(who)('withdrawalAction', { withdrawalId, op, ...o });
    await denied(act(u, 'approve'), /Not allowed/); await denied(act(u, 'complete', { paymentRef: 'FAKE1' }), /Not allowed/);
    await denied(act(seller, 'complete', { paymentRef: 'EP12345' }), /Admin approval/);
    await denied(act(admin, 'approve'), /Not ready/);
    await act(seller, 'sellerApprove'); await denied(act(seller, 'approve'), /Not allowed/); await act(admin, 'approve');
    await denied(act(u, 'cancel'), /too late/); await denied(act(seller, 'complete'), /payment reference/);
    const ref = `EP${Date.now()}`;
    await act(seller, 'complete', { paymentRef: ref }); await denied(act(seller, 'complete', { paymentRef: ref }), /Admin approval/);
    expect(await reconciles(u, { diamonds: 5_000_000 })).toMatchObject({ diamonds: 3_000_000, heldDiamonds: 0 });
    expect((await reconciles(seller)).coins).toBe(2_000_000);
    const second = await as(u)('requestWithdrawal', form());
    await as(admin)('withdrawalAction', { withdrawalId: second.withdrawalId, op: 'approve' });
    await denied(as(admin)('withdrawalAction', { withdrawalId: second.withdrawalId, op: 'complete', paymentRef: ref }), /already used/);
  });
  it('refunds once on cancel, flags shared accounts, blocks self review and new accounts', async () => {
    await settings(on);
    const u = await user({ diamonds: 5_000_000 }), v = await user({ diamonds: 5_000_000 }), fresh = await user({ diamonds: 5e6, ageDays: 1 });
    const f = form(); const a = await as(u)('requestWithdrawal', f);
    const r = await Promise.allSettled([1, 2, 3].map(() => as(u)('withdrawalAction', { withdrawalId: a.withdrawalId, op: 'cancel' })));
    expect(r.filter((x) => x.status === 'fulfilled').length).toBe(1);
    expect((await reconciles(u, { diamonds: 5_000_000 })).diamonds).toBe(5_000_000);
    const b = await as(v)('requestWithdrawal', { ...f, requestId: rid() });
    expect((await get(`withdrawal_requests/${b.withdrawalId}`)).flags).toContain('payout_account_shared');
    await denied(as(fresh)('requestWithdrawal', form()), /days old/);
    await db.doc(`wallets/${admin}`).update({ diamonds: 5e6 });
    const c = await as(admin)('requestWithdrawal', form());
    await denied(as(admin)('withdrawalAction', { withdrawalId: c.withdrawalId, op: 'approve' }), /Not allowed/);
  });
});

describe('coin trades', () => {
  it('holds coins and only the cash receiver can release them', async () => {
    await settings({ coinTradingEnabled: true });
    const seller = await user({ coins: 5_000_000 }), u = await user();
    await as(seller)('applySeller', { whatsapp: '+923001234567', city: 'Karachi' });
    await as(admin)('adminReview', { kind: 'seller', docId: seller, approve: true });
    const open = async (kind: string) => (await as(u)('createCoinRequest', { sellerId: seller, kind, coins: 2_000_000, requestId: rid() })).requestDocId;
    const buy = await open('buy'); const act = (who: string, requestDocId: string, op: string) => as(who)('coinRequestAction', { requestDocId, op });
    await denied(act(u, buy, 'accept'), /Only the seller/); await act(seller, buy, 'accept');
    expect(await get(`wallets/${seller}`)).toMatchObject({ coins: 3_000_000, heldCoins: 2_000_000 });
    await denied(act(u, buy, 'complete'), /received the payment/); await denied(act(seller, buy, 'cancel'), /support/);
    await act(seller, buy, 'complete'); await denied(act(seller, buy, 'complete'), /not ready/);
    expect((await reconciles(u)).coins).toBe(2_000_000);
    const sell = await open('sell'); await act(seller, sell, 'accept');
    await denied(act(seller, sell, 'complete'), /received the payment/); await act(seller, sell, 'cancel');
    expect(await reconciles(u)).toMatchObject({ coins: 2_000_000, heldCoins: 0 });
    expect(await reconciles(seller, { coins: 5_000_000 })).toMatchObject({ coins: 3_000_000, heldCoins: 0 });
  });
});

describe('payments', () => {
  it('mock purchase credits once, only for the owner', async () => {
    await settings({ payments: { mode: 'mock', legalApproved: false } });
    const u = await user(), v = await user();
    const { orderId } = await as(u)('createPayment', { packageId: 'p2', provider: 'mock' });
    await denied(as(v)('confirmMockPayment', { orderId }), /not found/);
    await Promise.all([1, 2, 3].map(() => as(u)('confirmMockPayment', { orderId })));
    expect((await reconciles(u)).coins).toBe(2_000_000);
  });
  it('live mode needs legal approval', async () => {
    await denied(as(admin)('adminSettings', { patch: { payments: { mode: 'live', legalApproved: false } } }), /legal approval/);
    await settings({ payments: { mode: 'live', legalApproved: false } });
    await denied(as(admin)('createPayment', { packageId: 'p2', provider: 'jazzcash' }), /not open/);
  });
  it('JazzCash signature and amount checks', async () => {
    const f: Record<string, string> = { pp_Amount: '28000', pp_ResponseCode: '000', pp_TxnRefNo: 'T1', pp_Empty: '' };
    f.pp_SecureHash = jazzCashHash(f, 'salt123');
    expect(verifyJazzCash(f, 'salt123')).toBe(true);
    expect(verifyJazzCash({ ...f, pp_Amount: '1' }, 'salt123') || verifyJazzCash({ pp_Amount: '1' }, 'salt123')).toBe(false);
    const u = await user(), o = `T${rid().slice(0, 8)}`;
    await db.doc(`payments/${o}`).set({ uid: u, coins: 100, paisa: 28_000, status: 'pending', provider: 'jazzcash', mode: 'sandbox' });
    expect(await settleOrder(o, { ok: true, paisa: 100 })).toBe('mismatch');
    expect((await get(`wallets/${u}`)).coins).toBe(0);
  });
});

describe('rewards, exchange, salary, admin', () => {
  it('tasks, wheel and exchange cannot be repeated', async () => {
    await settings(); const u = await user({ diamonds: 1000 });
    await as(u)('dailyTask', { taskId: 'checkin' }); await denied(as(u)('dailyTask', { taskId: 'checkin' }), /Already/);
    await denied(as(u)('dailyTask', { taskId: 'gift1' }), /not finished/); await denied(as(u)('dailyTask', { taskId: 'host120' }), /hosts/);
    await as(u)('spinWheel'); await denied(as(u)('spinWheel'), /tomorrow/);
    await as(u)('exchange', { from: 'points', amount: 50, requestId: rid() });
    await denied(as(u)('exchange', { from: 'diamonds', amount: 1001, requestId: rid() }), /balance/);
    expect((await reconciles(u, { diamonds: 1000 })).coins).toBe(500);
  });
  it('salary needs admin approval and pays once', async () => {
    const h = await user(); await db.doc(`users/${h}`).update({ isHost: true });
    await db.doc(`host_stats/${h}_2026-01`).set({ uid: h, month: '2026-01', minutes: 1300, diamonds: 25_000_000 });
    expect(await buildSalaries('2026-01')).toBe(1); expect(await buildSalaries('2026-01')).toBe(0);
    expect((await get(`wallets/${h}`)).diamonds).toBe(0);
    await as(admin)('adminReview', { kind: 'salary', docId: `${h}_2026-01`, approve: true });
    await denied(as(admin)('adminReview', { kind: 'salary', docId: `${h}_2026-01`, approve: true }), /Already/);
    expect((await reconciles(h)).diamonds).toBe(4_000_000);
  });
  it('users, moderators and stale claims cannot use money tools', async () => {
    const u = await user(), mod = await user({ role: 'moderator' }), ex = await user({ role: 'admin' });
    const adj = { targetUid: u, currency: 'coins', amount: 500, reason: 'support refund', requestId: rid() };
    await denied(as(null)('adminAdjustWallet', adj), /sign in/); await denied(as(u)('adminAdjustWallet', adj), /not allowed/); await denied(as(mod)('adminAdjustWallet', adj), /not allowed/);
    await db.doc(`users/${ex}`).update({ role: 'user' }); await denied(as(ex)('adminAdjustWallet', adj), /not allowed/);
    await as(admin)('adminAdjustWallet', adj); await as(admin)('adminAdjustWallet', adj);
    expect((await reconciles(u)).coins).toBe(500);
    expect((await db.collection('audit_logs').where('target', '==', u).get()).size).toBe(1);
  });
  it('exports a stable set of functions', () => expect(Object.keys(fns).length).toBeGreaterThan(40));
});
