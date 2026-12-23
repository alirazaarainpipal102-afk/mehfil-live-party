import { audit, call, db, FieldValue, fail, id, need, notify, once, periods, requestId, sha256, text, z, type DocumentData } from './core.js';
import { diamondsToPaisa, getSettings } from './settings.js';
import { Ledger } from './ledger.js';

/**
 * pending_seller -> pending_admin -> approved -> completed   (rejected / cancelled refund the hold)
 * Without a seller the request starts at pending_admin. Diamonds are held the moment it is created.
 */
export const requestWithdrawal = call('requestWithdrawal', z.object({
  diamonds: z.number().int().positive().max(1e12), method: z.enum(['jazzcash', 'easypaisa']),
  accountName: text(60, 3), accountNumber: z.string().regex(/^03[0-9]{9}$/, 'Use the format 03XXXXXXXXX'), sellerId: id.optional(), requestId,
}).strict(), { limit: 5, windowSec: 600 }, async ({ uid, data, user }) => {
  const s = await getSettings();
  const w = s.withdrawals;
  need(w.enabled, 'Withdrawals are not open yet.', 'unavailable');
  need(data.diamonds >= w.minDiamonds, `Minimum is ${w.minDiamonds} diamonds.`, 'invalid-argument');
  need(data.sellerId !== uid, 'Choose another seller.', 'invalid-argument');
  const ageDays = (Date.now() - user.createdAt.toMillis()) / 864e5;
  need(ageDays >= w.minAccountAgeDays, `Your account must be ${w.minAccountAgeDays} days old.`);
  const { day } = periods();
  const payoutKey = sha256(`${data.method}:${data.accountNumber}`);
  const r = await once(uid, data.requestId, 'withdrawal', async (tx) => {
    const usageRef = db.doc(`withdrawal_usage/${uid}`), payoutRef = db.doc(`payout_accounts/${payoutKey}`);
    const [usage, payout, seller] = await tx.getAll(usageRef, payoutRef, db.doc(`coin_sellers/${data.sellerId ?? '_none_'}`));
    const u = usage.data() ?? {};
    need(!u.openId, 'You already have an open withdrawal.', 'already-exists');
    const today = u.day === day ? u.total : 0;
    need(today + data.diamonds <= w.dailyMaxDiamonds, 'Daily withdrawal limit reached.');
    if (data.sellerId) need(seller.data()?.status === 'approved', 'Seller is not available.', 'not-found');
    const owners: string[] = payout.data()?.uids ?? [];
    const flags = [
      ...(owners.some((o) => o !== uid) ? ['payout_account_shared'] : []),
      ...(ageDays < 30 ? ['new_account'] : []),
      ...(!owners.includes(uid) ? ['new_payout_account'] : []),
    ];
    const ref = db.collection('withdrawal_requests').doc();
    const l = await new Ledger(tx, `wd_${ref.id}_hold`).load(uid);
    l.move(uid, 'diamonds', -data.diamonds, 'withdraw_hold', { withdrawalId: ref.id }).move(uid, 'heldDiamonds', data.diamonds, 'withdraw_hold', { withdrawalId: ref.id }).flush();
    const { requestId: _, ...rest } = data;
    tx.create(ref, {
      ...rest, sellerId: data.sellerId ?? null, uid, name: user.displayName, publicId: user.publicId, paisa: diamondsToPaisa(data.diamonds, s),
      rate: { diamondsPerUsd: s.diamondsPerUsd, pkrPerUsd: s.pkrPerUsd }, flags, open: true, status: data.sellerId ? 'pending_seller' : 'pending_admin', createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(usageRef, { openId: ref.id, day, total: today + data.diamonds });
    tx.set(payoutRef, { uids: FieldValue.arrayUnion(uid) }, { merge: true });
    return { withdrawalId: ref.id };
  });
  if (data.sellerId) await notify(data.sellerId, 'withdrawal_request', user.displayName, r);
  return r;
});

export const withdrawalAction = call('withdrawalAction', z.object({
  withdrawalId: id, op: z.enum(['cancel', 'sellerApprove', 'sellerDecline', 'approve', 'reject', 'complete']),
  paymentRef: z.string().trim().min(5).max(40).regex(/^[A-Za-z0-9-]+$/).optional(), reason: text(200).optional(),
}).strict(), { limit: 30 }, async ({ uid, data, role }) => {
  const ref = db.doc(`withdrawal_requests/${data.withdrawalId}`);
  const out = await db.runTransaction(async (tx) => {
    const q = (await tx.get(ref)).data();
    if (!q) return fail('not-found', 'Request not found.');
    const admin = role === 'admin' && q.uid !== uid; // nobody reviews their own payout
    const seller = q.sellerId === uid;
    const status: string = q.status;
    const patch: DocumentData = { updatedAt: FieldValue.serverTimestamp() };
    const refund = async () => {
      const l = await new Ledger(tx, `wd_${ref.id}_refund`).load(q.uid);
      l.move(q.uid, 'heldDiamonds', -q.diamonds, 'withdraw_refund', { withdrawalId: ref.id }).move(q.uid, 'diamonds', q.diamonds, 'withdraw_refund', { withdrawalId: ref.id }).flush();
      tx.set(db.doc(`withdrawal_usage/${q.uid}`), { openId: null }, { merge: true });
      patch.open = false;
    };
    switch (data.op) {
      case 'cancel':
        need(q.uid === uid, 'Not allowed.', 'permission-denied');
        need(status === 'pending_seller' || status === 'pending_admin', 'It is too late to cancel.');
        await refund(); patch.status = 'cancelled'; break;
      case 'sellerApprove':
        need(seller, 'Not allowed.', 'permission-denied'); need(status === 'pending_seller', 'Already handled.');
        patch.status = 'pending_admin'; patch.sellerApprovedAt = FieldValue.serverTimestamp(); break;
      case 'sellerDecline':
        need(seller, 'Not allowed.', 'permission-denied'); need(status === 'pending_seller', 'Already handled.');
        await refund(); patch.status = 'rejected'; patch.reason = data.reason ?? 'Seller declined'; break;
      case 'approve':
        need(admin, 'Not allowed.', 'permission-denied'); need(status === 'pending_admin', 'Not ready for approval.');
        patch.status = 'approved'; patch.approvedBy = uid; break;
      case 'reject':
        need(admin, 'Not allowed.', 'permission-denied'); need(q.open, 'Already closed.');
        await refund(); patch.status = 'rejected'; patch.reason = data.reason ?? ''; break;
      case 'complete': {
        need(q.uid !== uid && (admin || seller), 'Not allowed.', 'permission-denied'); need(status === 'approved', 'Admin approval is required first.');
        const pr = data.paymentRef;
        if (!pr) return fail('invalid-argument', 'Enter the payment reference.');
        const prRef = db.doc(`payment_refs/${q.method}_${pr.toUpperCase()}`);
        need(!(await tx.get(prRef)).exists, 'This payment reference was already used.', 'already-exists');
        const l = await new Ledger(tx, `wd_${ref.id}_done`).load(q.uid, ...(q.sellerId ? [q.sellerId] : []));
        l.move(q.uid, 'heldDiamonds', -q.diamonds, 'withdraw_paid', { withdrawalId: ref.id });
        // The seller paid cash from their own account, so they receive the value as coin stock.
        if (q.sellerId) l.move(q.sellerId, 'coins', q.diamonds, 'withdraw_settlement', { withdrawalId: ref.id });
        l.flush();
        tx.create(prRef, { withdrawalId: ref.id });
        tx.set(db.doc(`withdrawal_usage/${q.uid}`), { openId: null }, { merge: true });
        Object.assign(patch, { status: 'completed', open: false, paymentRef: pr, paidBy: uid }); break;
      }
    }
    tx.update(ref, patch);
    audit(tx, uid, `withdrawal.${data.op}`, ref.id, { from: status, to: patch.status });
    return { status: patch.status as string, owner: q.uid as string };
  });
  if (out.owner !== uid) await notify(out.owner, 'withdrawal', out.status, { withdrawalId: data.withdrawalId });
  return { status: out.status };
});
