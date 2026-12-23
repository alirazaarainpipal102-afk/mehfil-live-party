import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { audit, auth, call, db, FieldValue, fail, id, need, notify, once, requestId, text, Timestamp, z } from './core.js';
import { defaults, getSettings, hasBlocked, settingsSchema } from './settings.js';
import { Ledger } from './ledger.js';
import { defaultGifts } from './gifts.js';
import { emptyRoom, leaveInternal, leaveRoomTx } from './rooms.js';
import { moveCoinRequest } from './payments.js';
import { buildSalaries } from './groups.js';

const admin = { roles: ['admin' as const], limit: 60 };
const staff = { roles: ['admin' as const, 'moderator' as const], limit: 60 };

export const adminUser = call('adminUser', z.discriminatedUnion('op', [
  z.object({ op: z.literal('ban'), targetUid: id, reason: text(200, 3) }).strict(),
  z.object({ op: z.literal('unban'), targetUid: id }).strict(),
  z.object({ op: z.literal('role'), targetUid: id, role: z.enum(['user', 'moderator', 'admin']) }).strict(),
]), staff, async ({ uid, data, role }) => {
  need(data.targetUid !== uid, 'You cannot change your own account.', 'permission-denied');
  const ref = db.doc(`users/${data.targetUid}`), t = (await ref.get()).data();
  need(t && t.status !== 'deleted', 'User not found.', 'not-found');
  need(role === 'admin' || (t.role === 'user' && data.op !== 'role'), 'Only an admin can do this.', 'permission-denied');
  if (data.op === 'role') {
    await auth.setCustomUserClaims(data.targetUid, data.role === 'user' ? null : { role: data.role });
    await ref.update({ role: data.role });
  } else {
    const ban = data.op === 'ban';
    await ref.update({ status: ban ? 'banned' : 'active' });
    await auth.updateUser(data.targetUid, { disabled: ban });
    if (ban) {
      await auth.revokeRefreshTokens(data.targetUid);
      await leaveInternal(data.targetUid);
      for (const r of (await db.collection('rooms').where('hostId', '==', data.targetUid).where('status', '==', 'live').get()).docs) {
        await r.ref.update({ status: 'closed', closedByAdmin: true }); await emptyRoom(r.id);
      }
    }
  }
  await audit(null, uid, `user.${data.op}`, data.targetUid, data);
  return { ok: true };
});

const MAX_ADJUST = 1e11;
export const adminAdjustWallet = call('adminAdjustWallet', z.object({
  targetUid: id, currency: z.enum(['coins', 'diamonds', 'points']), amount: z.number().int().min(-MAX_ADJUST).max(MAX_ADJUST).refine((n) => n !== 0), reason: text(200, 5), requestId,
}).strict(), admin, async ({ uid, data }) => once(uid, data.requestId, 'adjust', async (tx) => {
  need((await tx.get(db.doc(`users/${data.targetUid}`))).exists, 'User not found.', 'not-found');
  const l = await new Ledger(tx, `adj_${uid}_${data.requestId}`).load(data.targetUid);
  l.move(data.targetUid, data.currency, data.amount, 'admin_adjust', { by: uid, reason: data.reason }).flush();
  audit(tx, uid, 'wallet.adjust', data.targetUid, { currency: data.currency, amount: data.amount, reason: data.reason });
  return { balance: l.get(data.targetUid)[data.currency] as number };
}));

export const adminSettings = call('adminSettings', z.object({ patch: settingsSchema.partial() }).strict(), admin, async ({ uid, data }) => {
  const merged = settingsSchema.parse({ ...(await getSettings()), ...data.patch });
  need(merged.payments.mode !== 'live' || merged.payments.legalApproved, 'Record legal approval before live payments.');
  need(merged.hostShareBps + merged.agencyCommissionBps <= 9000, 'Payout shares are too high.', 'invalid-argument');
  await db.runTransaction(async (tx) => { tx.set(db.doc('app_settings/public'), merged); audit(tx, uid, 'settings.update', 'public', data.patch); });
  return { ok: true };
});

const assetUrl = z.string().url().startsWith('https://').max(1000);
export const adminCatalog = call('adminCatalog', z.discriminatedUnion('op', [
  z.object({ op: z.literal('seed') }).strict(),
  z.object({ op: z.literal('gift'), id, name: text(30, 1), nameUr: text(30, 1), price: z.number().int().min(100).max(1e9), effect: z.enum(['float', 'burst', 'drive', 'fullscreen']), imageUrl: assetUrl.or(z.literal('')).default(''), enabled: z.boolean() }).strict(),
  z.object({ op: z.literal('track'), id, title: text(80, 1), artist: text(80), url: assetUrl, license: text(300, 5), lyrics: z.array(z.object({ t: z.number().min(0), line: z.string().max(200) })).max(300).default([]), enabled: z.boolean() }).strict(),
]), admin, async ({ uid, data }) => {
  if (data.op === 'seed') {
    const batch = db.batch();
    if (!(await db.doc('app_settings/public').get()).exists) batch.set(db.doc('app_settings/public'), defaults);
    const have = new Set((await db.collection('gifts').get()).docs.map((d) => d.id));
    defaultGifts.filter((g) => !have.has(g.id)).forEach(({ id: gid, ...g }, i) => batch.set(db.doc(`gifts/${gid}`), { ...g, imageUrl: '', enabled: true, order: i }));
    await batch.commit();
  } else if (data.op === 'gift') {
    const { op: _o, id: gid, ...g } = data;
    await db.doc(`gifts/${gid}`).set({ ...g, order: g.price }, { merge: true });
  } else {
    const { op: _o, id: tid, ...t } = data;
    await db.doc(`music_tracks/${tid}`).set({ ...t, addedBy: uid }, { merge: true });
  }
  await audit(null, uid, `catalog.${data.op}`, 'id' in data ? data.id : 'defaults', data);
  return { ok: true };
});

export const adminReview = call('adminReview', z.object({ kind: z.enum(['seller', 'host', 'agency', 'salary']), docId: id, approve: z.boolean(), reason: text(200).default('') }).strict(), admin,
  async ({ uid, data }) => {
    const status = data.approve ? 'approved' : 'rejected';
    const owner = await db.runTransaction(async (tx) => {
      const path = { seller: 'seller_applications', host: 'host_applications', agency: 'agencies', salary: 'salary_records' }[data.kind];
      const ref = db.doc(`${path}/${data.docId}`), a = (await tx.get(ref)).data();
      if (!a) return fail('not-found', 'Record not found.');
      need(a.status === 'pending', 'Already reviewed.', 'already-exists');
      const who: string = a.uid ?? a.ownerId;
      need(who !== uid, 'You cannot review your own record.', 'permission-denied');
      const uref = db.doc(`users/${who}`);
      const u = (await tx.get(uref)).data();
      if (data.approve) {
        need(u?.status === 'active', 'This account is not active.');
        if (data.kind === 'seller') {
          tx.set(db.doc(`coin_sellers/${who}`), { uid: who, name: a.name, photo: u.photoUrl, publicId: a.publicId, whatsapp: a.whatsapp, city: a.city, online: false, status: 'approved', approvedAt: FieldValue.serverTimestamp() });
          tx.update(uref, { isSeller: true });
        } else if (data.kind === 'host') {
          tx.set(db.doc(`hosts/${who}`), { uid: who, name: a.name, publicId: a.publicId, agencyId: a.agencyId, since: FieldValue.serverTimestamp() });
          tx.update(uref, { isHost: true, agencyId: a.agencyId });
          if (a.agencyId) tx.update(db.doc(`agencies/${a.agencyId}`), { hostCount: FieldValue.increment(1) });
        } else if (data.kind === 'salary') {
          const l = await new Ledger(tx, `salary_${data.docId}`).load(who);
          l.move(who, 'diamonds', a.salary, 'salary', { month: a.month }).flush();
        }
      }
      tx.update(ref, { status, reviewedBy: uid, reason: data.reason, reviewedAt: FieldValue.serverTimestamp() });
      audit(tx, uid, `${data.kind}.${status}`, data.docId, { reason: data.reason });
      return who;
    });
    await notify(owner, `${data.kind}_${status}`, data.reason);
    return { status };
  });

export const adminRevokeSeller = call('adminRevokeSeller', z.object({ targetUid: id }).strict(), admin, async ({ uid, data }) => {
  const b = db.batch();
  b.update(db.doc(`coin_sellers/${data.targetUid}`), { status: 'revoked', online: false });
  b.update(db.doc(`users/${data.targetUid}`), { isSeller: false });
  await b.commit(); await audit(null, uid, 'seller.revoke', data.targetUid);
  return { ok: true };
});
export const adminResolveTrade = call('adminResolveTrade', z.object({ requestDocId: id, op: z.enum(['complete', 'cancel']), reason: text(200, 5) }).strict(), admin, async ({ uid, data }) => {
  const q = (await db.doc(`coin_requests/${data.requestDocId}`).get()).data();
  need(q && !q.parties.includes(uid), 'You cannot resolve your own trade.', 'permission-denied');
  const r = await moveCoinRequest(data.requestDocId, data.op, uid, true);
  await audit(null, uid, `trade.${data.op}`, data.requestDocId, { reason: data.reason });
  return r;
});
export const adminBuildSalaries = call('adminBuildSalaries', z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }).strict(), admin, async ({ data }) => ({ created: await buildSalaries(data.month) }));

export const resolveReport = call('resolveReport', z.object({ reportId: id, status: z.enum(['actioned', 'dismissed']), note: text(300).default(''), hideMoment: z.boolean().default(false) }).strict(), staff,
  async ({ uid, data }) => {
    const ref = db.doc(`reports/${data.reportId}`), r = (await ref.get()).data();
    need(r, 'Report not found.', 'not-found');
    if (data.hideMoment && r.kind === 'moment') await db.doc(`moments/${r.targetId}`).update({ hidden: true });
    await ref.update({ status: data.status, note: data.note, resolvedBy: uid, resolvedAt: FieldValue.serverTimestamp() });
    await audit(null, uid, 'report.resolve', data.reportId, data);
    return { ok: true };
  });

/* ----------------------------- Background work ----------------------------- */
export async function sweepPresence(staleMs = 180_000) {
  const before = Date.now() - staleMs;
  const old = await db.collectionGroup('members').where('lastSeen', '<', Timestamp.fromMillis(before)).limit(300).get();
  for (const d of old.docs) if (d.ref.path.startsWith('room_members/')) await leaveRoomTx(d.ref.parent.parent!.id, d.id, before);
  return old.size;
}
export const sweep = onSchedule({ schedule: 'every 5 minutes', timeoutSeconds: 240 }, async () => { await sweepPresence(); });
/** Popularity cools down every hour so new rooms can surface. */
export const coolRooms = onSchedule('every 60 minutes', async () => {
  const hot = await db.collection('rooms').where('heat', '>', 0).limit(400).get();
  const b = db.batch();
  hot.docs.forEach((d) => b.update(d.ref, { heat: Math.floor(d.data().heat / 2) }));
  await b.commit();
});

export const onDirectMessage = onDocumentCreated('messages/{cid}/items/{mid}', async (e) => {
  const m = e.data?.data(); if (!m) return;
  const users = e.params.cid.split('_'), to = users.find((u) => u !== m.uid)!;
  const profiles = await db.getAll(...users.map((u) => db.doc(`users/${u}`)));
  const ref = db.doc(`messages/${e.params.cid}`);
  await db.runTransaction(async (tx) => {
    // Triggers can be delivered twice; the event id guards the unread counter.
    const cur = (await tx.get(ref)).data();
    if (cur?.lastEvent === e.id) return;
    tx.set(ref, {
      users, last: m.type === 'text' ? String(m.text).slice(0, 80) : m.type, lastType: m.type, lastBy: m.uid, updatedAt: m.createdAt, lastEvent: e.id,
      info: Object.fromEntries(profiles.map((p) => [p.id, { name: p.data()?.displayName ?? '', photo: p.data()?.photoUrl ?? '' }])),
      unread: { [to]: FieldValue.increment(1) },
    }, { merge: true });
  });
});
export const onComment = onDocumentCreated('moments/{mid}/comments/{cid}', async (e) => {
  const c = e.data?.data(); if (!c) return;
  if (hasBlocked(await getSettings(), c.text)) { await e.data!.ref.delete(); return; }
  await db.doc(`moments/${e.params.mid}`).update({ comments: FieldValue.increment(1) });
});
export const onMoment = onDocumentCreated('moments/{mid}', async (e) => {
  if (hasBlocked(await getSettings(), e.data?.data().text ?? '')) await e.data!.ref.update({ hidden: true });
});
export const onRoomChat = onDocumentCreated('rooms/{rid}/messages/{mid}', async (e) => {
  const m = e.data?.data();
  if (m?.type === 'text' && hasBlocked(await getSettings(), m.text)) await e.data!.ref.delete();
});
