import { onSchedule } from 'firebase-functions/v2/scheduler';
import { call, db, FieldValue, fail, id, need, notify, once, periods, pub, requestId, text, z, Timestamp } from './core.js';
import { getSettings, hasBlocked, type Settings } from './settings.js';
import { Ledger } from './ledger.js';

/* -------------------------------- Families -------------------------------- */
export const createFamily = call('createFamily', z.object({ name: text(24, 3), tag: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/), motto: text(100).default(''), requestId }).strict(),
  { limit: 5 }, async ({ uid, data }) => {
    const s = await getSettings();
    need(!hasBlocked(s, data.name, data.motto, data.tag), 'Please choose different words.', 'invalid-argument');
    return once(uid, data.requestId, 'family', async (tx) => {
      const uref = db.doc(`users/${uid}`), tref = db.doc(`family_tags/${data.tag}`);
      const [u, t] = await tx.getAll(uref, tref);
      const me = u.data()!;
      need(!me.familyId, 'Leave your family first.');
      need(!t.exists, 'That tag is taken.', 'already-exists');
      const l = await new Ledger(tx, `fam_${uid}_${data.requestId}`).load(uid);
      l.move(uid, 'coins', -s.familyCreateCost, 'family_create').flush();
      const f = db.collection('families').doc();
      tx.create(tref, { familyId: f.id });
      tx.create(f, { name: data.name, tag: data.tag, motto: data.motto, ownerId: uid, ownerName: me.displayName, memberCount: 1, exp: 0, weekly: {}, createdAt: FieldValue.serverTimestamp() });
      tx.create(f.collection('members').doc(uid), { uid, ...pub(me), role: 'owner', contribution: 0, joinedAt: FieldValue.serverTimestamp() });
      tx.update(uref, { familyId: f.id, familyName: data.name, familyTag: data.tag });
      return { familyId: f.id };
    });
  });

export const familyAction = call('familyAction', z.discriminatedUnion('op', [
  z.object({ op: z.literal('request'), familyId: id }).strict(),
  z.object({ op: z.literal('accept'), familyId: id, targetUid: id }).strict(),
  z.object({ op: z.literal('decline'), familyId: id, targetUid: id }).strict(),
  z.object({ op: z.literal('remove'), familyId: id, targetUid: id }).strict(),
  z.object({ op: z.literal('elder'), familyId: id, targetUid: id, on: z.boolean() }).strict(),
  z.object({ op: z.literal('leave'), familyId: id }).strict(),
  z.object({ op: z.literal('claim'), familyId: id }).strict(),
  z.object({ op: z.literal('event'), familyId: id, title: text(60, 3), startsAt: z.number().int(), roomId: id.optional() }).strict(),
]), { limit: 30 }, async ({ uid, data, user }) => {
  const f = db.doc(`families/${data.familyId}`), mem = (u: string) => f.collection('members').doc(u), req = (u: string) => f.collection('requests').doc(u);
  const target = 'targetUid' in data ? data.targetUid : uid;
  const s = await getSettings();
  const say = await db.runTransaction(async (tx) => {
    const [fs, me, tm, tr, tu] = await tx.getAll(f, mem(uid), mem(target), req(target), db.doc(`users/${target}`));
    const fam = fs.data();
    if (!fam) return fail('not-found', 'Family not found.');
    const role = me.data()?.role, officer = role === 'owner' || role === 'elder';
    const drop = () => {
      tx.delete(mem(target)); tx.update(f, { memberCount: FieldValue.increment(-1) });
      tx.update(db.doc(`users/${target}`), { familyId: null, familyName: null, familyTag: null });
    };
    switch (data.op) {
      case 'request':
        need(!user.familyId, 'Leave your family first.');
        need(fam.memberCount < 200, 'This family is full.');
        tx.set(req(uid), { uid, ...pub(user), createdAt: FieldValue.serverTimestamp() });
        return [fam.ownerId, 'family_request'];
      case 'accept':
        need(officer, 'Not allowed.', 'permission-denied'); need(tr.exists, 'Request not found.', 'not-found');
        need(fam.memberCount < 200, 'This family is full.');
        tx.delete(req(target));
        if (tu.data()?.familyId || tu.data()?.status !== 'active') return null;
        tx.create(mem(target), { uid: target, ...pub(tu.data()!), role: 'member', contribution: 0, joinedAt: FieldValue.serverTimestamp() });
        tx.update(f, { memberCount: FieldValue.increment(1) });
        tx.update(tu.ref, { familyId: f.id, familyName: fam.name, familyTag: fam.tag });
        return [target, 'family_accepted'];
      case 'decline': need(officer, 'Not allowed.', 'permission-denied'); tx.delete(req(target)); return null;
      case 'remove':
        need(officer && tm.exists && tm.data()!.role !== 'owner' && (role === 'owner' || tm.data()!.role === 'member'), 'Not allowed.', 'permission-denied');
        drop(); return null;
      case 'elder':
        need(role === 'owner' && tm.exists && target !== uid, 'Not allowed.', 'permission-denied');
        tx.update(mem(target), { role: data.on ? 'elder' : 'member' }); return null;
      case 'leave':
        need(me.exists, 'You are not a member.');
        if (role === 'owner') {
          need(fam.memberCount === 1, 'Remove all members before closing the family.');
          tx.delete(f); tx.delete(db.doc(`family_tags/${fam.tag}`)); tx.delete(mem(uid));
          tx.update(db.doc(`users/${uid}`), { familyId: null, familyName: null, familyTag: null });
        } else drop();
        return null;
      case 'claim': {
        const { week } = periods();
        const cref = f.collection('claims').doc(`${week}_${uid}`);
        need(me.exists, 'You are not a member.', 'permission-denied');
        need(!(await tx.get(cref)).exists, 'Already claimed this week.', 'already-exists');
        need((fam.weekly?.[week] ?? 0) >= s.familyWeeklyGoal, 'The family has not reached the weekly goal.');
        need((me.data()![`week_${week}`] ?? 0) > 0, 'Contribute this week to claim.');
        // One family reward per person per week, even after switching families.
        const l = await new Ledger(tx, `famreward_${uid}_${week}`).load(uid);
        l.move(uid, 'points', s.familyWeeklyRewardPoints, 'family_reward', { familyId: f.id }).flush();
        tx.create(cref, { uid }); return null;
      }
      case 'event':
        need(officer, 'Not allowed.', 'permission-denied');
        need(data.startsAt > Date.now() && data.startsAt < Date.now() + 60 * 864e5, 'Choose a time in the next 60 days.', 'invalid-argument');
        need(!hasBlocked(s, data.title), 'Please choose different words.', 'invalid-argument');
        tx.create(f.collection('events').doc(), { title: data.title, startsAt: Timestamp.fromMillis(data.startsAt), roomId: data.roomId ?? null, by: uid }); return null;
    }
  });
  if (say) await notify(say[0], say[1], user.displayName, { familyId: data.familyId });
  return { ok: true };
});

/* ----------------------------- Hosts & agencies ---------------------------- */
const cnicLast = z.string().regex(/^[0-9]{4}$/, 'Last 4 digits only');
export const applyHost = call('applyHost', z.object({ talent: text(200, 5), agencyCode: z.string().max(12).optional(), adult: z.literal(true) }).strict(), { limit: 5 }, async ({ uid, data, user }) => {
  need(!user.isHost, 'You are already a host.', 'already-exists');
  const ref = db.doc(`host_applications/${uid}`);
  need((await ref.get()).data()?.status !== 'pending', 'You already applied.', 'already-exists');
  let agencyId: string | null = null;
  if (data.agencyCode) {
    const a = await db.collection('agencies').where('code', '==', data.agencyCode.toUpperCase()).where('status', '==', 'approved').limit(1).get();
    need(!a.empty, 'Agency code not found.', 'not-found');
    agencyId = a.docs[0].id;
  }
  await ref.set({ uid, name: user.displayName, publicId: user.publicId, talent: data.talent, agencyId, status: 'pending', createdAt: FieldValue.serverTimestamp() });
  return { ok: true };
});
export const registerAgency = call('registerAgency', z.object({ name: text(40, 3), contact: z.string().regex(/^\+?[0-9]{10,15}$/), cnicLast4: cnicLast }).strict(), { limit: 5 }, async ({ uid, data, user }) => {
  const ref = db.doc(`agencies/${uid}`);
  await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    need(!cur || cur.status === 'rejected', 'You already registered an agency.', 'already-exists');
    tx.set(ref, { name: data.name, ownerId: uid, ownerName: user.displayName, code: `A${user.publicId}`, status: 'pending', earned: 0, hostCount: 0, createdAt: FieldValue.serverTimestamp() });
    tx.set(ref.collection('private').doc('kyc'), { contact: data.contact, cnicLast4: data.cnicLast4 });
  });
  return { ok: true };
});
export const removeAgencyHost = call('removeAgencyHost', z.object({ targetUid: id }).strict(), { limit: 20 }, async ({ uid, data }) => {
  const u = db.doc(`users/${data.targetUid}`);
  await db.runTransaction(async (tx) => {
    const t = (await tx.get(u)).data();
    // Agency owner removes a host, or a host leaves by themselves.
    need(t?.agencyId && (t.agencyId === uid || data.targetUid === uid), 'Not allowed.', 'permission-denied');
    tx.update(u, { agencyId: null });
    tx.set(db.doc(`hosts/${data.targetUid}`), { agencyId: null }, { merge: true });
    tx.update(db.doc(`agencies/${t.agencyId}`), { hostCount: FieldValue.increment(-1) });
  });
  return { ok: true };
});

export const salaryFor = (tiers: Settings['salaryTiers'], minutes: number, diamonds: number) =>
  tiers.filter((t) => minutes >= t.minMinutes && diamonds >= t.minDiamonds).reduce((m, t) => Math.max(m, t.salary), 0);

/** Prepares last month's salary records. An administrator must approve each before anything is credited. */
export async function buildSalaries(month: string) {
  const s = await getSettings();
  const stats = await db.collection('host_stats').where('month', '==', month).get();
  let n = 0;
  for (const d of stats.docs) {
    const h = d.data(), minutes = h.minutes ?? 0, diamonds = h.diamonds ?? 0;
    const salary = salaryFor(s.salaryTiers, minutes, diamonds);
    if (!salary) continue;
    const u = (await db.doc(`users/${h.uid}`).get()).data();
    if (!u?.isHost || u.status !== 'active') continue;
    const created = await db.doc(`salary_records/${h.uid}_${month}`).create({ uid: h.uid, name: u.displayName, agencyId: u.agencyId ?? null, month, minutes, diamonds, salary, status: 'pending', createdAt: FieldValue.serverTimestamp() })
      .then(() => true, (e) => { if (e.code === 6) return false; throw e; });
    if (created) n++;
  }
  return n;
}
export const monthlySalaries = onSchedule({ schedule: '30 0 1 * *', timeZone: 'Asia/Karachi', timeoutSeconds: 540 }, async () => {
  await buildSalaries(periods(new Date(Date.now() - 3 * 864e5)).month);
});
