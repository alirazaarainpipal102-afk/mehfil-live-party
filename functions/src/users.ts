import { randomInt } from 'node:crypto';
import { auth, bootstrapAdminEmail, call, db, FieldValue, fail, need, periods, photoUrl, text, z, Timestamp, notify, id, once, requestId, type Transaction } from './core.js';
import { getSettings, hasBlocked, bps } from './settings.js';
import { Ledger } from './ledger.js';
import { leaveInternal } from './rooms.js';

export function bump(tx: Transaction, uid: string, metric: string, n = 1) {
  const { day } = periods();
  tx.set(db.doc(`daily_progress/${uid}_${day}`), { uid, day, counts: { [metric]: FieldValue.increment(n) } }, { merge: true });
}

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{4,20}$/, 'Use 4-20 letters, numbers, dot or underscore');
const profileFields = {
  displayName: text(30, 2), bio: text(200), country: z.string().length(2).toUpperCase(),
  gender: z.enum(['male', 'female', 'other', 'unspecified']), photoUrl,
};

/** Creates profile + wallet + unique public id. Safe to call on every sign-in. */
export const bootstrapUser = call('bootstrapUser', z.object({ displayName: text(30).optional(), photoUrl: photoUrl.optional() }).strict(),
  { limit: 20, allowNoProfile: true, allowBanned: true }, async ({ uid, data, token }) => {
    const ref = db.doc(`users/${uid}`);
    if (!(await ref.get()).exists) {
      for (let attempt = 0; ; attempt++) {
        const publicId = randomInt(10_000_000, 99_999_999);
        try {
          await db.runTransaction(async (tx) => {
            if ((await tx.get(ref)).exists) return;
            const idRef = db.doc(`user_ids/${publicId}`);
            if ((await tx.get(idRef)).exists) throw new Error('retry');
            const uname = `user${publicId}`;
            tx.create(idRef, { uid });
            tx.create(db.doc(`usernames/${uname}`), { uid });
            tx.create(ref, {
              uid, publicId, username: uname, displayName: data.displayName || String(token.name ?? '').slice(0, 30) || `Guest ${publicId % 10000}`,
              photoUrl: data.photoUrl ?? '', bio: '', country: 'PK', gender: 'unspecified',
              level: 1, exp: 0, vipLevel: 0, followers: 0, following: 0, isHost: false, isSeller: false, agencyId: null, familyId: null,
              role: 'user', status: 'active', createdAt: FieldValue.serverTimestamp(),
            });
            tx.create(db.doc(`wallets/${uid}`), { coins: 0, diamonds: 0, points: 0, heldCoins: 0, heldDiamonds: 0, totalSpent: 0, totalEarned: 0 });
          });
          break;
        } catch (e) { if ((e as Error).message !== 'retry' || attempt > 8) throw e; }
      }
    }
    // First administrator: a verified e-mail that matches the deploy-time parameter.
    const boss = bootstrapAdminEmail.value().trim().toLowerCase();
    if (boss && token.email_verified === true && String(token.email).toLowerCase() === boss && token.role !== 'admin') {
      await auth.setCustomUserClaims(uid, { role: 'admin' });
      await ref.update({ role: 'admin' });
      return { ok: true, refreshToken: true };
    }
    return { ok: true, refreshToken: false };
  });

export const updateProfile = call('updateProfile', z.object({ username: username.optional(), ...z.object(profileFields).partial().shape }).strict(),
  { limit: 10 }, async ({ uid, data, user }) => {
    const s = await getSettings();
    need(!hasBlocked(s, data.displayName ?? '', data.bio ?? '', data.username ?? ''), 'Please choose different words.', 'invalid-argument');
    await db.runTransaction(async (tx) => {
      const patch: Record<string, unknown> = { ...data };
      if (data.username && data.username !== user.username) {
        const nref = db.doc(`usernames/${data.username}`);
        need(!(await tx.get(nref)).exists, 'That username is taken.', 'already-exists');
        const cur = (await tx.get(db.doc(`users/${uid}`))).data()!;
        tx.create(nref, { uid });
        tx.delete(db.doc(`usernames/${cur.username}`));
      }
      tx.update(db.doc(`users/${uid}`), patch);
    });
    return { ok: true };
  });

export const toggleFollow = call('toggleFollow', z.object({ targetUid: id }).strict(), { limit: 40 }, async ({ uid, data, user }) => {
  need(uid !== data.targetUid, 'You cannot follow yourself.', 'invalid-argument');
  const fref = db.doc(`follows/${uid}_${data.targetUid}`), tref = db.doc(`users/${data.targetUid}`);
  const following = await db.runTransaction(async (tx) => {
    const [f, t, b] = await tx.getAll(fref, tref, db.doc(`users/${data.targetUid}/blocks/${uid}`));
    need(t.exists, 'User not found.', 'not-found');
    if (!f.exists) need(!b.exists, 'You cannot follow this user.', 'permission-denied');
    const d = f.exists ? -1 : 1;
    if (f.exists) tx.delete(fref); else tx.create(fref, { follower: uid, target: data.targetUid, createdAt: FieldValue.serverTimestamp() });
    tx.update(tref, { followers: FieldValue.increment(d) });
    tx.update(db.doc(`users/${uid}`), { following: FieldValue.increment(d) });
    return !f.exists;
  });
  if (following) await notify(data.targetUid, 'follow', user.displayName, { uid });
  return { following };
});

export const friendAction = call('friendAction', z.object({ targetUid: id, op: z.enum(['request', 'accept', 'remove']) }).strict(), { limit: 30 },
  async ({ uid, data, user }) => {
    need(uid !== data.targetUid, 'Choose another user.', 'invalid-argument');
    const users = [uid, data.targetUid].sort();
    const ref = db.doc(`friendships/${users.join('_')}`);
    const status = await db.runTransaction(async (tx) => {
      const [f, t, b] = await tx.getAll(ref, db.doc(`users/${data.targetUid}`), db.doc(`users/${data.targetUid}/blocks/${uid}`));
      need(t.exists, 'User not found.', 'not-found');
      const cur = f.data();
      if (data.op === 'remove') { if (cur) tx.delete(ref); return 'none'; }
      if (data.op === 'accept' || (cur?.status === 'pending' && cur.requestedBy !== uid)) {
        need(cur?.status === 'pending' && cur.requestedBy !== uid, 'No request to accept.');
        tx.update(ref, { status: 'accepted', acceptedAt: FieldValue.serverTimestamp() });
        return 'accepted';
      }
      need(!b.exists, 'You cannot add this user.', 'permission-denied');
      need(!cur, 'Request already sent.', 'already-exists');
      tx.create(ref, { users, requestedBy: uid, status: 'pending', createdAt: FieldValue.serverTimestamp() });
      return 'pending';
    });
    if (status !== 'none') await notify(data.targetUid, status === 'accepted' ? 'friend_accepted' : 'friend_request', user.displayName, { uid });
    return { status };
  });

export const toggleLike = call('toggleLike', z.object({ momentId: id }).strict(), { limit: 60 }, async ({ uid, data }) => {
  const m = db.doc(`moments/${data.momentId}`), l = m.collection('likes').doc(uid);
  return db.runTransaction(async (tx) => {
    const [ms, ls] = await tx.getAll(m, l);
    need(ms.exists, 'Post not found.', 'not-found');
    if (ls.exists) tx.delete(l); else tx.create(l, { uid, at: FieldValue.serverTimestamp() });
    tx.update(m, { likes: FieldValue.increment(ls.exists ? -1 : 1) });
    return { liked: !ls.exists };
  });
});

export const dailyTask = call('dailyTask', z.object({ taskId: z.string().max(40) }).strict(), { limit: 20 }, async ({ uid, data, user }) => {
  const s = await getSettings();
  const t = s.tasks.find((x) => x.id === data.taskId);
  if (!t) return fail('not-found', 'Task not found.');
  need(!t.hostOnly || user.isHost, 'This task is for hosts.', 'permission-denied');
  const { day } = periods();
  const pref = db.doc(`daily_progress/${uid}_${day}`);
  await db.runTransaction(async (tx) => {
    const p = (await tx.get(pref)).data() ?? {};
    need(!p.claimed?.[t.id], 'Already claimed today.', 'already-exists');
    need(t.metric === 'checkin' || (p.counts?.[t.metric] ?? 0) >= t.target, 'Task is not finished yet.');
    const l = await new Ledger(tx, `task_${uid}_${day}_${t.id}`).load(uid);
    l.move(uid, 'points', t.points, 'task', { taskId: t.id }).flush();
    tx.set(pref, { uid, day, claimed: { [t.id]: true } }, { merge: true });
  });
  return { points: t.points };
});

/** points -> coins and diamonds -> coins (one way; coins never convert back). */
export const exchange = call('exchange', z.object({ from: z.enum(['points', 'diamonds']), amount: z.number().int().positive().max(1e12), requestId }).strict(),
  { limit: 10 }, async ({ uid, data }) => {
    const s = await getSettings();
    const coins = data.from === 'points' ? data.amount * s.pointsToCoins : bps(data.amount, s.diamondsToCoinsBps);
    need(coins > 0, 'Amount is too small.', 'invalid-argument');
    return once(uid, data.requestId, 'exchange', async (tx) => {
      const l = await new Ledger(tx, `ex_${uid}_${data.requestId}`).load(uid);
      l.move(uid, data.from, -data.amount, 'exchange').move(uid, 'coins', coins, 'exchange').flush();
      return { coins };
    });
  });

/** Free once-a-day wheel. No coins can be staked: paid chance games are gambling. */
export const spinWheel = call('spinWheel', z.object({}).strict(), { limit: 5 }, async ({ uid }) => {
  const s = await getSettings();
  const { day } = periods();
  let roll = randomInt(s.wheel.reduce((a, w) => a + w.weight, 0));
  const index = s.wheel.findIndex((w) => (roll -= w.weight) < 0);
  await db.runTransaction(async (tx) => {
    const pref = db.doc(`daily_progress/${uid}_${day}`);
    need(!(await tx.get(pref)).data()?.spun, 'Come back tomorrow for another free spin.', 'already-exists');
    const l = await new Ledger(tx, `wheel_${uid}_${day}`).load(uid);
    l.move(uid, 'points', s.wheel[index].points, 'wheel').flush();
    tx.set(pref, { uid, day, spun: true }, { merge: true });
  });
  return { index, points: s.wheel[index].points };
});

/** Removes personal data and the login. Ledger rows stay (financial record) but hold only the opaque uid. */
export const deleteAccount = call('deleteAccount', z.object({ confirm: z.literal('DELETE') }).strict(), { limit: 5, allowBanned: true }, async ({ uid, user }) => {
  const [w, open, trades, fam, room] = await Promise.all([
    db.doc(`wallets/${uid}`).get(),
    db.collection('withdrawal_requests').where('uid', '==', uid).where('open', '==', true).limit(1).get(),
    db.collection('coin_requests').where('parties', 'array-contains', uid).where('open', '==', true).limit(1).get(),
    db.collection('families').where('ownerId', '==', uid).limit(1).get(),
    db.collection('rooms').where('hostId', '==', uid).get(),
  ]);
  need(open.empty && trades.empty && !w.data()?.heldCoins && !w.data()?.heldDiamonds, 'Finish or cancel your open requests first.');
  need(fam.empty, 'Close your family first.');
  await leaveInternal(uid);
  const batch = db.batch();
  room.docs.forEach((r) => batch.update(r.ref, { status: 'closed', hostName: 'Deleted user', hostPhoto: '' }));
  batch.set(db.doc(`users/${uid}`), { uid, displayName: 'Deleted user', photoUrl: '', bio: '', status: 'deleted', role: 'user', level: 1, deletedAt: Timestamp.now() });
  if (user.username) batch.delete(db.doc(`usernames/${user.username}`));
  if (user.isSeller) batch.delete(db.doc(`coin_sellers/${uid}`));
  if (user.familyId) {
    batch.delete(db.doc(`families/${user.familyId}/members/${uid}`));
    batch.update(db.doc(`families/${user.familyId}`), { memberCount: FieldValue.increment(-1) });
  }
  await batch.commit();
  const mine = [
    db.collection('moments').where('uid', '==', uid), db.collection('follows').where('follower', '==', uid),
    db.collection('follows').where('target', '==', uid), db.collection('friendships').where('users', 'array-contains', uid),
    db.collection(`users/${uid}/notifications`), db.collection(`users/${uid}/blocks`), db.collection('messages').where('users', 'array-contains', uid),
  ];
  for (const q of mine) for (const d of (await q.get()).docs) await db.recursiveDelete(d.ref);
  const { getStorage } = await import('firebase-admin/storage');
  for (const p of ['avatars', 'moments', 'rooms']) await getStorage().bucket().deleteFiles({ prefix: `${p}/${uid}/`, force: true }).catch(() => undefined);
  await auth.deleteUser(uid);
  return { ok: true };
});
