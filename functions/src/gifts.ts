import { call, db, FieldValue, fail, id, need, once, periods, pub, requestId, z, type DocumentData, type Transaction } from './core.js';
import { bps, frameFor, getSettings, levelFor, vipFor } from './settings.js';
import { Ledger } from './ledger.js';
import { bump } from './users.js';

/** Original catalogue; admins can edit prices or add gifts without an app update. */
export const defaultGifts = [
  { id: 'rose', name: 'Rose', nameUr: 'گلاب', price: 2_000, effect: 'float' },
  { id: 'chai', name: 'Chai', nameUr: 'چائے', price: 10_000, effect: 'float' },
  { id: 'heart', name: 'Dil', nameUr: 'دل', price: 50_000, effect: 'burst' },
  { id: 'lantern', name: 'Lantern', nameUr: 'فانوس', price: 100_000, effect: 'burst' },
  { id: 'crown', name: 'Crown', nameUr: 'تاج', price: 500_000, effect: 'fullscreen' },
  { id: 'car', name: 'Royal Car', nameUr: 'شاہی گاڑی', price: 1_000_000, effect: 'drive' },
  { id: 'lion', name: 'Lion', nameUr: 'شیر', price: 5_000_000, effect: 'fullscreen' },
  { id: 'palace', name: 'Sheesh Mahal', nameUr: 'شیش محل', price: 10_000_000, effect: 'fullscreen' },
];

export function board(tx: Transaction, kind: string, key: string, amount: number, info: object) {
  const p = periods();
  for (const [span, k] of [['daily', p.day], ['weekly', p.week]] as const)
    tx.set(db.doc(`leaderboards/${kind}_${span}_${k}/entries/${key}`), { ...info, score: FieldValue.increment(amount), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export const sendGift = call('sendGift', z.object({
  roomId: id, giftId: id, count: z.number().int().min(1).max(999), receivers: z.array(id).min(1).max(30), requestId,
}).strict(), { limit: 60 }, async ({ uid, data }) => {
  const receivers = [...new Set(data.receivers)];
  need(!receivers.includes(uid), 'You cannot send gifts to yourself.', 'invalid-argument');
  const s = await getSettings();
  return once(uid, data.requestId, 'gift', async (tx) => {
    const roomRef = db.doc(`rooms/${data.roomId}`);
    const mem = (u: string) => db.doc(`room_members/${data.roomId}/members/${u}`);
    const [gs, rs, me, ...rest] = await tx.getAll(db.doc(`gifts/${data.giftId}`), roomRef, db.doc(`users/${uid}`), mem(uid),
      ...receivers.map(mem), ...receivers.map((u) => db.doc(`users/${u}`)));
    const [myMember, ...others] = rest;
    const gift = gs.data(), room = rs.data(), sender = me.data()!;
    if (!gift || !gift.enabled) return fail('not-found', 'Gift is not available.');
    if (!room || room.status !== 'live') return fail('not-found', 'This room is closed.');
    need(myMember.exists, 'Join the room first.', 'permission-denied');
    need(others.slice(0, receivers.length).every((m) => m.exists), 'The receiver left the room.');
    const users = others.slice(receivers.length).map((u) => u.data() as DocumentData);
    const agencyIds = [...new Set(users.map((u) => u.agencyId).filter(Boolean))] as string[];
    const agencies = new Map(agencyIds.length ? (await tx.getAll(...agencyIds.map((a) => db.doc(`agencies/${a}`)))).map((a) => [a.id, a.data()]) : []);
    const active = (a: string) => agencies.get(a)?.status === 'approved' ? agencies.get(a) : undefined;

    const each = gift.price * data.count, total = each * receivers.length;
    need(Number.isSafeInteger(total) && total > 0, 'Invalid amount', 'invalid-argument');
    const ledger = await new Ledger(tx, `gift_${uid}_${data.requestId}`)
      .load(uid, ...receivers, ...agencyIds.map((a) => active(a)?.ownerId).filter(Boolean));

    const meta = { giftId: gs.id, count: data.count, roomId: data.roomId };
    ledger.move(uid, 'coins', -total, 'gift_sent', { ...meta, to: receivers }).stat(uid, 'totalSpent', total);
    const share = bps(each, s.hostShareBps), commission = bps(each, s.agencyCommissionBps);
    const { month } = periods();
    receivers.forEach((u, i) => {
      ledger.move(u, 'diamonds', share, 'gift_received', { ...meta, from: uid }).stat(u, 'totalEarned', share);
      tx.set(db.doc(`host_stats/${u}_${month}`), { uid: u, month, diamonds: FieldValue.increment(share), agencyId: users[i].agencyId ?? null }, { merge: true });
      bump(tx, u, 'receive_gift', data.count);
      if (share) board(tx, 'hosts', u, share, pub(users[i]));
      const a = users[i].agencyId && active(users[i].agencyId);
      if (a && commission) {
        ledger.move(a.ownerId, 'diamonds', commission, 'agency_commission', { ...meta, host: u });
        tx.update(db.doc(`agencies/${users[i].agencyId}`), { earned: FieldValue.increment(commission) });
      }
    });
    ledger.flush();

    const gain = Math.floor(total / s.coinsPerExp);
    const exp = (sender.exp ?? 0) + gain, roomExp = (room.exp ?? 0) + gain, roomLevel = levelFor(roomExp);
    tx.update(me.ref, { exp, level: levelFor(exp), vipLevel: vipFor(ledger.get(uid).totalSpent) });
    tx.update(roomRef, { exp: roomExp, level: roomLevel, frame: frameFor(roomLevel), heat: FieldValue.increment(gain) });
    bump(tx, uid, 'send_gift', data.count);
    board(tx, 'gifters', uid, total, pub(sender));
    board(tx, 'rooms', data.roomId, total, { name: room.title, photo: room.coverUrl || room.hostPhoto, level: roomLevel });
    if (sender.familyId && gain) {
      const { week } = periods();
      const fam = db.doc(`families/${sender.familyId}`);
      tx.update(fam, { exp: FieldValue.increment(gain), [`weekly.${week}`]: FieldValue.increment(gain) });
      tx.set(fam.collection('members').doc(uid), { contribution: FieldValue.increment(gain), [`week_${week}`]: FieldValue.increment(gain) }, { merge: true });
      board(tx, 'families', sender.familyId, total, { name: sender.familyName ?? '', photo: '' });
    }
    tx.create(roomRef.collection('messages').doc(), {
      type: 'gift', uid, ...pub(sender), giftId: gs.id, giftName: gift.name, giftNameUr: gift.nameUr, effect: gift.effect, count: data.count,
      to: receivers, toNames: users.map((u) => u.displayName), total, createdAt: FieldValue.serverTimestamp(),
    });
    return { total, balance: ledger.get(uid).coins as number };
  });
});
