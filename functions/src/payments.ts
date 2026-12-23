import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { call, db, FieldValue, fail, id, isEmulator, need, notify, once, requestId, z, type Role } from './core.js';
import { getSettings, type Settings } from './settings.js';
import { Ledger } from './ledger.js';

const JC_MERCHANT = defineString('JAZZCASH_MERCHANT_ID', { default: '' });
const JC_RETURN = defineString('JAZZCASH_RETURN_URL', { default: '' });
const JC_PASSWORD = defineSecret('JAZZCASH_PASSWORD');
const JC_SALT = defineSecret('JAZZCASH_INTEGRITY_SALT');

/**
 * Mock and sandbox orders create spendable coins without real money, so outside the emulator
 * only an administrator may use them. Live mode additionally needs the legal-approval switch.
 */
export function assertPaymentsAllowed(s: Settings, role: Role) {
  const { mode, legalApproved } = s.payments;
  need(mode !== 'disabled', 'Coin purchases are not open yet.', 'unavailable');
  if (mode === 'live') need(legalApproved, 'Coin purchases are not open yet.', 'unavailable');
  else need(isEmulator() || role === 'admin', 'Coin purchases are in test mode.', 'unavailable');
}

/** JazzCash hosted checkout: HMAC-SHA256 over "salt&v1&v2..." of non-empty pp_ fields sorted by name. */
export function jazzCashHash(fields: Record<string, string>, salt: string) {
  const values = Object.keys(fields).filter((k) => /^pp/i.test(k) && k !== 'pp_SecureHash' && fields[k] !== '').sort().map((k) => fields[k]);
  return createHmac('sha256', salt).update([salt, ...values].join('&')).digest('hex').toUpperCase();
}
export function verifyJazzCash(fields: Record<string, string>, salt: string) {
  const got = Buffer.from(String(fields.pp_SecureHash ?? '').toUpperCase()), want = Buffer.from(jazzCashHash(fields, salt));
  return got.length === want.length && timingSafeEqual(got, want);
}
const stamp = (d: Date) => new Date(d.getTime() + 5 * 36e5).toISOString().replace(/\D/g, '').slice(0, 14);

export const createPayment = call('createPayment', z.object({ packageId: id, provider: z.enum(['mock', 'jazzcash', 'easypaisa', 'card']) }).strict(),
  { limit: 10, secrets: [JC_PASSWORD, JC_SALT] }, async ({ uid, data, role }) => {
    const s = await getSettings();
    assertPaymentsAllowed(s, role);
    const pack = s.packages.find((p) => p.id === data.packageId);
    if (!pack) return fail('not-found', 'Package not found.');
    need((data.provider === 'mock') === (s.payments.mode === 'mock'), 'This payment method is not available.', 'unavailable');
    // JazzCash hosted checkout also accepts bank cards. Easypaisa needs its own merchant contract.
    need(data.provider !== 'easypaisa', 'Easypaisa is waiting for merchant approval.', 'unavailable');
    const orderId = `T${stamp(new Date())}${randomUUID().slice(0, 5)}`.toUpperCase();
    const order = { uid, packageId: pack.id, coins: pack.coins, paisa: pack.paisa, provider: data.provider, mode: s.payments.mode, status: 'pending', createdAt: FieldValue.serverTimestamp() };
    if (data.provider === 'mock') {
      await db.doc(`payments/${orderId}`).create(order);
      return { orderId, mode: 'mock' as const };
    }
    const salt = JC_SALT.value(), pw = JC_PASSWORD.value();
    need(JC_MERCHANT.value() && JC_RETURN.value() && salt && salt !== 'unset' && pw !== 'unset', 'JazzCash is not configured yet.', 'unavailable');
    const now = new Date();
    const fields: Record<string, string> = {
      pp_Version: '1.1', pp_TxnType: data.provider === 'card' ? 'MPAY' : 'MWALLET', pp_Language: 'EN', pp_MerchantID: JC_MERCHANT.value(), pp_Password: pw,
      pp_TxnRefNo: orderId, pp_Amount: String(pack.paisa), pp_TxnCurrency: 'PKR', pp_TxnDateTime: stamp(now), pp_TxnExpiryDateTime: stamp(new Date(now.getTime() + 36e5)),
      pp_BillReference: orderId, pp_Description: 'Mehfil coins', pp_ReturnURL: JC_RETURN.value(),
    };
    fields.pp_SecureHash = jazzCashHash(fields, salt);
    await db.doc(`payments/${orderId}`).create(order);
    const host = s.payments.mode === 'live' ? 'payments' : 'sandbox';
    return { orderId, mode: s.payments.mode, url: `https://${host}.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/`, fields };
  });

/** Credits an order once: the ledger reference is the order id, and the status is checked in the same transaction. */
export async function settleOrder(orderId: string, paid: { ok: boolean; paisa?: number; providerRef?: string }) {
  const ref = db.doc(`payments/${orderId}`);
  return db.runTransaction(async (tx) => {
    const o = (await tx.get(ref)).data();
    if (!o) return 'unknown';
    if (o.status !== 'pending') return o.status as string;
    if (!paid.ok) { tx.update(ref, { status: 'failed', updatedAt: FieldValue.serverTimestamp() }); return 'failed'; }
    if (paid.paisa !== undefined && paid.paisa !== o.paisa) { tx.update(ref, { status: 'mismatch', paidPaisa: paid.paisa }); return 'mismatch'; }
    const l = await new Ledger(tx, `pay_${orderId}`).load(o.uid);
    l.move(o.uid, 'coins', o.coins, 'purchase', { orderId, provider: o.provider, mode: o.mode }).flush();
    tx.update(ref, { status: 'paid', providerRef: paid.providerRef ?? '', updatedAt: FieldValue.serverTimestamp() });
    return 'paid';
  });
}

export const confirmMockPayment = call('confirmMockPayment', z.object({ orderId: id }).strict(), { limit: 10 }, async ({ uid, data, role }) => {
  const s = await getSettings();
  need(s.payments.mode === 'mock', 'Test payments are off.', 'unavailable');
  assertPaymentsAllowed(s, role);
  const o = (await db.doc(`payments/${data.orderId}`).get()).data();
  need(o?.uid === uid && o.provider === 'mock', 'Order not found.', 'not-found');
  return { status: await settleOrder(data.orderId, { ok: true }) };
});

/** Return/IPN endpoint. Trusts nothing except the HMAC, then re-checks the amount against the stored order. */
export const jazzcashCallback = onRequest({ secrets: [JC_SALT], maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).send('Method not allowed'); return; }
  const f = Object.fromEntries(Object.entries(req.body ?? {}).map(([k, v]) => [k, String(v)]));
  const salt = JC_SALT.value();
  if (!salt || salt === 'unset' || !verifyJazzCash(f, salt)) { logger.warn('jazzcash: bad signature'); res.status(400).send('Invalid signature'); return; }
  if (!/^T[0-9A-F]{19}$/.test(f.pp_TxnRefNo ?? '')) { res.status(400).send('Invalid reference'); return; }
  const status = await settleOrder(f.pp_TxnRefNo, { ok: f.pp_ResponseCode === '000', paisa: Number(f.pp_Amount), providerRef: f.pp_RetreivalReferenceNo });
  res.status(200).send(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:sans-serif;background:#0b0713;color:#fff;text-align:center;padding-top:30vh"><h2>${status === 'paid' ? 'Payment received' : 'Payment not completed'}</h2><p>You can return to Mehfil Live Party.</p>`);
});

/* ------------------------------ Coin sellers ------------------------------ */
const phone = z.string().regex(/^\+?[0-9]{10,15}$/, 'Enter a valid phone number');

export const applySeller = call('applySeller', z.object({ whatsapp: phone, city: z.string().trim().min(2).max(40), note: z.string().trim().max(300).default('') }).strict(),
  { limit: 5, windowSec: 3600 }, async ({ uid, data, user }) => {
    const ref = db.doc(`seller_applications/${uid}`);
    const cur = (await ref.get()).data();
    need(!user.isSeller && cur?.status !== 'pending', 'You already applied.', 'already-exists');
    await ref.set({ uid, name: user.displayName, publicId: user.publicId, ...data, status: 'pending', createdAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });

export const setSellerOnline = call('setSellerOnline', z.object({ online: z.boolean() }).strict(), { limit: 20 }, async ({ uid, data, user }) => {
  need(user.isSeller, 'Sellers only.', 'permission-denied');
  await db.doc(`coin_sellers/${uid}`).update({ online: data.online });
  return { ok: true };
});

/**
 * buy : seller accepts (coins held) -> buyer pays outside the app -> seller completes -> buyer credited.
 * sell: seller accepts (user's coins held) -> seller pays outside the app -> USER completes -> seller credited.
 * The party that receives cash is always the one who releases the coins.
 */
export const createCoinRequest = call('createCoinRequest', z.object({ sellerId: id, kind: z.enum(['buy', 'sell']), coins: z.number().int().min(100_000).max(1e10), requestId }).strict(),
  { limit: 10 }, async ({ uid, data, user }) => {
    const s = await getSettings();
    need(s.coinTradingEnabled, 'Coin trading is not open yet.', 'unavailable');
    need(uid !== data.sellerId, 'Choose another seller.', 'invalid-argument');
    const r = await once(uid, data.requestId, 'coin_request', async (tx) => {
      const seller = (await tx.get(db.doc(`coin_sellers/${data.sellerId}`))).data();
      need(seller?.status === 'approved', 'Seller is not available.', 'not-found');
      const open = await tx.get(db.collection('coin_requests').where('userId', '==', uid).where('open', '==', true).limit(3));
      need(open.size < 3, 'Finish your open requests first.');
      const ref = db.collection('coin_requests').doc();
      const { coinsToPaisa } = await import('./settings.js');
      tx.create(ref, {
        userId: uid, userName: user.displayName, sellerId: data.sellerId, sellerName: seller.name, parties: [uid, data.sellerId],
        kind: data.kind, coins: data.coins, paisa: coinsToPaisa(data.coins, s), status: 'pending', open: true, createdAt: FieldValue.serverTimestamp(),
      });
      return { requestDocId: ref.id };
    });
    await notify(data.sellerId, 'coin_request', user.displayName, r);
    return r;
  });

export async function moveCoinRequest(reqId: string, op: 'accept' | 'complete' | 'cancel', actor: string, admin = false) {
  const ref = db.doc(`coin_requests/${reqId}`);
  return db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data();
    if (!q) return fail('not-found', 'Request not found.');
    need(admin || q.parties.includes(actor), 'Not allowed.', 'permission-denied');
    const [from, to] = q.kind === 'buy' ? [q.sellerId, q.userId] : [q.userId, q.sellerId];
    const l = await new Ledger(tx, `cr_${reqId}_${op}`).load(from, to);
    const done = (status: string, open: boolean) => { l.flush(); tx.update(ref, { status, open, updatedAt: FieldValue.serverTimestamp(), ...(admin ? { resolvedBy: actor } : {}) }); return { status }; };
    if (op === 'accept') {
      need(q.status === 'pending' && actor === q.sellerId, 'Only the seller can accept.');
      l.move(from, 'coins', -q.coins, 'trade_hold', { reqId }).move(from, 'heldCoins', q.coins, 'trade_hold', { reqId });
      return done('accepted', true);
    }
    if (op === 'complete') {
      need(q.status === 'accepted', 'This request is not ready.');
      need(admin || actor === from, 'Only the person who received the payment can release coins.', 'permission-denied');
      l.move(from, 'heldCoins', -q.coins, 'trade_out', { reqId, to }).move(to, 'coins', q.coins, 'trade_in', { reqId, from });
      return done('completed', false);
    }
    need(q.status === 'pending' || q.status === 'accepted', 'This request is closed.');
    // After acceptance money may already have moved, so only the holder's counterparty or an admin can cancel.
    need(admin || q.status === 'pending' || actor === to, 'Ask support to cancel an accepted request.', 'permission-denied');
    if (q.status === 'accepted') l.move(from, 'heldCoins', -q.coins, 'trade_release', { reqId }).move(from, 'coins', q.coins, 'trade_release', { reqId });
    return done('cancelled', false);
  });
}
export const coinRequestAction = call('coinRequestAction', z.object({ requestDocId: id, op: z.enum(['accept', 'complete', 'cancel']) }).strict(), { limit: 30 },
  async ({ uid, data }) => {
    const s = await getSettings();
    // Closing trades stops new exposure, but people can always finish or cancel what is open.
    need(s.coinTradingEnabled || data.op !== 'accept', 'Coin trading is not open yet.', 'unavailable');
    return moveCoinRequest(data.requestDocId, data.op, uid);
  });
