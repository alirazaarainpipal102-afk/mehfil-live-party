import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import agora from 'agora-token';
import { defineSecret, defineString } from 'firebase-functions/params';
import { call, db, FieldValue, fail, id, need, notify, periods, photoUrl, pub, text, Timestamp, z, type DocumentData, type Role } from './core.js';
import { frameFor, getSettings, hasBlocked, maxSeats } from './settings.js';
import { bump } from './users.js';

const APP_ID = defineString('AGORA_APP_ID', { default: '' });
const APP_CERT = defineSecret('AGORA_APP_CERTIFICATE');
/** Short lifetime limits how long a removed speaker could keep using an old token. */
export const TOKEN_TTL = 900;

export const CATEGORIES = ['music', 'game', 'poetry', 'friendship', 'funny', 'family'] as const;
const password = z.string().min(4).max(20);
export const hashPassword = (p: string, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(p, salt, 32).toString('hex')}`;
export const checkPassword = (p: string, stored: string) => {
  const [salt, h] = stored.split(':');
  return timingSafeEqual(scryptSync(p, salt, 32), Buffer.from(h, 'hex'));
};

export interface Seat { uid?: string; name?: string; photo?: string; level?: number; publicId?: number; muted?: boolean; hostMuted?: boolean; locked?: boolean; seatedAt?: Timestamp }
export type Seats = Record<string, Seat>;
export const seatOf = (seats: Seats, uid: string) => Object.keys(seats).find((k) => seats[k].uid === uid);
const emptySeat = (s?: Seat): Seat => ({ locked: s?.locked ?? false });
const refs = (roomId: string) => ({
  room: db.doc(`rooms/${roomId}`), seats: db.doc(`room_seats/${roomId}`), secret: db.doc(`rooms/${roomId}/private/secret`),
  member: (u: string) => db.doc(`room_members/${roomId}/members/${u}`), ban: (u: string) => db.doc(`rooms/${roomId}/bans/${u}`),
  invite: (u: string) => db.doc(`rooms/${roomId}/invites/${u}`),
});

export const canManage = (room: DocumentData, uid: string, role: Role) => room.hostId === uid || (room.coHosts ?? []).includes(uid) || role !== 'user';

/** Credits time spent on the microphone to daily tasks and monthly host statistics. */
function creditSeatTime(tx: FirebaseFirestore.Transaction, uid: string, seat?: Seat, until = Date.now()) {
  if (!seat?.seatedAt) return;
  const minutes = Math.min(720, Math.floor((until - seat.seatedAt.toMillis()) / 60000));
  if (minutes < 1) return;
  bump(tx, uid, 'seat_minutes', minutes);
  const { month } = periods();
  tx.set(db.doc(`host_stats/${uid}_${month}`), { uid, month, minutes: FieldValue.increment(minutes) }, { merge: true });
}

export const createRoom = call('createRoom', z.object({
  title: text(40, 3), category: z.enum(CATEGORIES), type: z.enum(['public', 'private', 'password']),
  password: password.optional(), seatCount: z.number().int().min(8).max(12), coverUrl: photoUrl.default(''),
}).strict(), { limit: 5, windowSec: 600 }, async ({ uid, data, user }) => {
  need(data.type !== 'password' || data.password, 'Set a room password.', 'invalid-argument');
  need(!hasBlocked(await getSettings(), data.title), 'Please choose a different title.', 'invalid-argument');
  // Room id is derived from the owner so parallel requests cannot create two rooms.
  const roomId = `r${user.publicId}`;
  const r = refs(roomId);
  await db.runTransaction(async (tx) => {
    const old = (await tx.get(r.room)).data();
    need(!old || old.status === 'closed', 'You already have a room.', 'already-exists');
    need(!old?.closedByAdmin, 'This room was closed by moderators.', 'permission-denied');
    tx.set(r.room, {
      title: data.title, category: data.category, type: data.type, coverUrl: data.coverUrl, seatCount: data.seatCount,
      hostId: uid, hostName: user.displayName, hostPhoto: user.photoUrl, country: user.country, coHosts: [],
      level: old?.level ?? 1, exp: old?.exp ?? 0, frame: frameFor(old?.level ?? 1), announcement: '', onlineCount: 0, heat: 0,
      status: 'live', music: null, karaoke: null, titleLower: data.title.toLowerCase(), createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(r.seats, { seats: Object.fromEntries(Array.from({ length: data.seatCount }, (_, i) => [i, {}])) });
    if (data.password) tx.set(r.secret, { hash: hashPassword(data.password) }); else tx.delete(r.secret);
  });
  return { roomId };
});

export const updateRoom = call('updateRoom', z.object({
  roomId: id, title: text(40, 3).optional(), category: z.enum(CATEGORIES).optional(), announcement: text(300).optional(),
  type: z.enum(['public', 'private', 'password']).optional(), password: password.optional(), coverUrl: photoUrl.optional(),
  seatCount: z.number().int().min(8).max(30).optional(), close: z.literal(true).optional(),
}).strict(), { limit: 20 }, async ({ uid, data, role }) => {
  const { roomId, password: pw, close, ...patch } = data;
  need(!hasBlocked(await getSettings(), data.title ?? '', data.announcement ?? ''), 'Please choose different words.', 'invalid-argument');
  const r = refs(roomId);
  await db.runTransaction(async (tx) => {
    const [rs, ss] = await tx.getAll(r.room, r.seats);
    const room = rs.data();
    if (!room) return fail('not-found', 'Room not found.');
    need(canManage(room, uid, role), 'Only the host can do this.', 'permission-denied');
    const owner = room.hostId === uid || role !== 'user';
    need(owner || Object.keys(patch).every((k) => k === 'announcement') && !pw && !close, 'Only the host can do this.', 'permission-denied');
    const out: DocumentData = { ...patch };
    if (patch.title) out.titleLower = patch.title.toLowerCase();
    if (pw) tx.set(r.secret, { hash: hashPassword(pw) });
    if (patch.type === 'password') need(pw || room.type === 'password', 'Set a room password.', 'invalid-argument');
    if (patch.seatCount && patch.seatCount !== room.seatCount) {
      need(patch.seatCount <= maxSeats(room.level), `Reach a higher room level to unlock ${patch.seatCount} seats.`);
      const seats: Seats = ss.data()!.seats;
      const next: Seats = {};
      for (let i = 0; i < patch.seatCount; i++) next[i] = seats[i] ?? {};
      need(Object.keys(seats).every((k) => Number(k) < patch.seatCount! || !seats[k].uid), 'Clear the last seats first.');
      tx.set(r.seats, { seats: next });
    }
    if (close) { out.status = 'closed'; if (room.hostId !== uid) out.closedByAdmin = true; }
    if (Object.keys(out).length) tx.update(r.room, out);
  });
  if (close) await emptyRoom(roomId);
  return { ok: true };
});

export async function emptyRoom(roomId: string) {
  const m = await db.collection(`room_members/${roomId}/members`).get();
  for (const d of m.docs) await leaveRoomTx(roomId, d.id);
}

export async function leaveRoomTx(roomId: string, uid: string, staleBefore?: number) {
  const r = refs(roomId), state = db.doc(`user_state/${uid}`);
  await db.runTransaction(async (tx) => {
    const [ms, ss, st, rs] = await tx.getAll(r.member(uid), r.seats, state, r.room);
    if (!ms.exists) return;
    if (staleBefore && ms.data()!.lastSeen.toMillis() > staleBefore) return;
    const seats: Seats = ss.data()?.seats ?? {};
    const k = seatOf(seats, uid);
    if (k !== undefined) {
      creditSeatTime(tx, uid, seats[k], staleBefore ? ms.data()!.lastSeen.toMillis() : undefined);
      tx.update(r.seats, { [`seats.${k}`]: emptySeat(seats[k]) });
    }
    tx.delete(r.member(uid));
    if (rs.exists) {
      const patch: DocumentData = { onlineCount: Math.max(0, (rs.data()!.onlineCount ?? 0) - 1) };
      if (rs.data()!.karaoke?.uid === uid) patch.karaoke = null;
      if (rs.data()!.music?.uid === uid) patch.music = null;
      tx.update(r.room, patch);
    }
    if (st.data()?.roomId === roomId) tx.delete(state);
  });
}
export async function leaveInternal(uid: string) {
  const cur = (await db.doc(`user_state/${uid}`).get()).data()?.roomId;
  if (cur) await leaveRoomTx(cur, uid);
}

export const joinRoom = call('joinRoom', z.object({ roomId: id, password: z.string().max(20).optional() }).strict(), { limit: 15 }, async ({ uid, data, user, role }) => {
  const prev = (await db.doc(`user_state/${uid}`).get()).data()?.roomId;
  const r = refs(data.roomId);
  await db.runTransaction(async (tx) => {
    const [rs, ms, bs, is, sec, ss] = await tx.getAll(r.room, r.member(uid), r.ban(uid), r.invite(uid), r.secret, r.seats);
    const room = rs.data();
    if (!room || room.status !== 'live') return fail('not-found', 'This room is closed.');
    const manager = canManage(room, uid, role);
    need(manager || !bs.exists || bs.data()!.until.toMillis() < Date.now(), 'You were removed from this room.', 'permission-denied');
    if (!manager && !ms.exists) {
      if (room.type === 'private') need(is.exists, 'This room is invite-only.', 'permission-denied');
      if (room.type === 'password') need(is.exists || (data.password && sec.exists && checkPassword(data.password, sec.data()!.hash)), 'Wrong room password.', 'permission-denied');
    }
    tx.set(r.member(uid), { uid, ...pub(user), publicId: user.publicId, isHost: room.hostId === uid, joinedAt: ms.data()?.joinedAt ?? FieldValue.serverTimestamp(), lastSeen: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(db.doc(`user_state/${uid}`), { roomId: data.roomId });
    if (!ms.exists) {
      tx.update(r.room, { onlineCount: FieldValue.increment(1), exp: FieldValue.increment(1) });
      bump(tx, uid, 'join_room');
      tx.create(r.room.collection('messages').doc(), { type: 'join', uid, ...pub(user), createdAt: FieldValue.serverTimestamp() });
    }
    const seats: Seats = ss.data()!.seats;
    if (room.hostId === uid && seatOf(seats, uid) === undefined && !seats[0]?.uid) tx.update(r.seats, { 'seats.0': sit(uid, user, seats[0]) });
  });
  if (prev && prev !== data.roomId) await leaveRoomTx(prev, uid);
  return { ok: true };
});

const sit = (uid: string, user: DocumentData, s?: Seat): Seat => ({
  uid, name: user.displayName, photo: user.photoUrl, level: user.level, publicId: user.publicId,
  muted: false, hostMuted: false, locked: s?.locked ?? false, seatedAt: Timestamp.now(),
});

export const leaveRoom = call('leaveRoom', z.object({ roomId: id }).strict(), { limit: 30, allowBanned: true }, async ({ uid, data }) => {
  await leaveRoomTx(data.roomId, uid);
  return { ok: true };
});

const seat = z.number().int().min(0).max(29);
export const seatAction = call('seatAction', z.discriminatedUnion('op', [
  z.object({ roomId: id, op: z.literal('take'), index: seat }).strict(),
  z.object({ roomId: id, op: z.literal('leave') }).strict(),
  z.object({ roomId: id, op: z.literal('mute'), muted: z.boolean() }).strict(),
  z.object({ roomId: id, op: z.literal('lock'), index: seat, locked: z.boolean() }).strict(),
  z.object({ roomId: id, op: z.literal('hostMute'), targetUid: id, muted: z.boolean() }).strict(),
  z.object({ roomId: id, op: z.literal('remove'), targetUid: id }).strict(),
  z.object({ roomId: id, op: z.literal('invite'), targetUid: id, index: seat }).strict(),
]), { limit: 60 }, async ({ uid, data, user, role }) => {
  const r = refs(data.roomId);
  const target = 'targetUid' in data ? data.targetUid : uid;
  await db.runTransaction(async (tx) => {
    const [rs, ss, ms, ts] = await tx.getAll(r.room, r.seats, r.member(uid), r.member(target));
    const room = rs.data();
    if (!room || room.status !== 'live') return fail('not-found', 'This room is closed.');
    const seats: Seats = ss.data()!.seats;
    const manager = canManage(room, uid, role);
    need(ms.exists || role !== 'user', 'Join the room first.', 'permission-denied');
    if (['lock', 'hostMute', 'remove', 'invite'].includes(data.op)) {
      need(manager, 'Only the host can do this.', 'permission-denied');
      need(target === uid || target !== room.hostId, 'The host cannot be changed.', 'permission-denied');
    }
    const mine = seatOf(seats, target);
    const set = (k: string | number, v: Seat) => tx.update(r.seats, { [`seats.${k}`]: v });
    switch (data.op) {
      case 'take': {
        const s = seats[data.index];
        need(s, 'Seat does not exist.', 'not-found');
        need(!s.uid || s.uid === uid, 'Seat is taken.');
        const invited = ms.data()?.seatInvite === data.index;
        need(manager || invited || (!s.locked && data.index !== 0), data.index === 0 ? 'This seat is for the host.' : 'This seat is locked.', 'permission-denied');
        const next = sit(uid, user, s);
        if (mine !== undefined && mine !== String(data.index)) {
          Object.assign(next, { muted: seats[mine].muted, hostMuted: seats[mine].hostMuted, seatedAt: seats[mine].seatedAt });
          set(mine, emptySeat(seats[mine]));
        }
        if (mine !== String(data.index)) set(data.index, next);
        if (invited) tx.update(r.member(uid), { seatInvite: FieldValue.delete() });
        break;
      }
      case 'leave': case 'remove':
        if (mine === undefined) return;
        creditSeatTime(tx, target, seats[mine]);
        set(mine, emptySeat(seats[mine]));
        break;
      case 'mute':
        need(mine !== undefined, 'Take a seat first.');
        need(data.muted || !seats[mine].hostMuted, 'The host muted you.', 'permission-denied');
        tx.update(r.seats, { [`seats.${mine}.muted`]: data.muted });
        break;
      case 'hostMute':
        need(mine !== undefined, 'User is not on a seat.');
        tx.update(r.seats, { [`seats.${mine}.hostMuted`]: data.muted, [`seats.${mine}.muted`]: data.muted });
        break;
      case 'lock':
        need(seats[data.index], 'Seat does not exist.', 'not-found');
        tx.update(r.seats, { [`seats.${data.index}.locked`]: data.locked });
        break;
      case 'invite':
        need(ts.exists, 'User is not in the room.');
        need(seats[data.index] && !seats[data.index].uid, 'Seat is taken.');
        tx.update(r.member(target), { seatInvite: data.index });
        break;
    }
  });
  return { ok: true };
});

export const roomModeration = call('roomModeration', z.object({
  roomId: id, targetUid: id, op: z.enum(['kick', 'ban', 'unban', 'cohost', 'uncohost', 'invite']),
}).strict(), { limit: 30 }, async ({ uid, data, user, role }) => {
  const r = refs(data.roomId);
  const room = (await r.room.get()).data();
  if (!room) return fail('not-found', 'Room not found.');
  need(canManage(room, uid, role), 'Only the host can do this.', 'permission-denied');
  need(data.targetUid !== room.hostId, 'The host cannot be changed.', 'permission-denied');
  const owner = room.hostId === uid || role !== 'user';
  if (data.op === 'cohost' || data.op === 'uncohost') {
    need(owner, 'Only the host can choose co-hosts.', 'permission-denied');
    need(data.op === 'uncohost' || (room.coHosts ?? []).length < 5, 'You can have up to 5 co-hosts.');
    await r.room.update({ coHosts: data.op === 'cohost' ? FieldValue.arrayUnion(data.targetUid) : FieldValue.arrayRemove(data.targetUid) });
  } else if (data.op === 'unban') {
    await r.ban(data.targetUid).delete();
  } else if (data.op === 'invite') {
    need((await db.doc(`users/${data.targetUid}`).get()).exists, 'User not found.', 'not-found');
    await r.invite(data.targetUid).set({ by: uid, at: FieldValue.serverTimestamp() });
    await notify(data.targetUid, 'room_invite', user.displayName, { roomId: data.roomId, title: room.title });
  } else {
    need(owner || !(room.coHosts ?? []).includes(data.targetUid), 'Co-hosts cannot remove each other.', 'permission-denied');
    // A kick blocks return for 10 minutes; a ban is effectively permanent.
    const ms = data.op === 'kick' ? 600_000 : 3650 * 864e5;
    await r.ban(data.targetUid).set({ by: uid, kind: data.op, until: Timestamp.fromMillis(Date.now() + ms) });
    await r.invite(data.targetUid).delete();
    if (data.op === 'ban') await r.room.update({ coHosts: FieldValue.arrayRemove(data.targetUid) });
    await leaveRoomTx(data.roomId, data.targetUid);
  }
  return { ok: true };
});

/** Issues a short-lived RTC token. Publish rights only while the caller holds a seat. */
export const agoraToken = call('agoraToken', z.object({ roomId: id }).strict(), { limit: 40, secrets: [APP_CERT] }, async ({ uid, data, user }) => {
  const appId = APP_ID.value(), cert = APP_CERT.value();
  need(/^[0-9a-f]{32}$/i.test(appId) && /^[0-9a-f]{32}$/i.test(cert), 'Voice service is not configured yet.', 'unavailable');
  const r = refs(data.roomId);
  const [ms, ss, rs] = await db.getAll(r.member(uid), r.seats, r.room);
  need(ms.exists && rs.data()?.status === 'live', 'Join the room first.', 'permission-denied');
  const speaker = seatOf(ss.data()?.seats ?? {}, uid) !== undefined;
  const role = speaker ? agora.RtcRole.PUBLISHER : agora.RtcRole.SUBSCRIBER;
  const token = agora.RtcTokenBuilder.buildTokenWithUid(appId, cert, data.roomId, user.publicId, role, TOKEN_TTL, TOKEN_TTL);
  return { appId, token, channel: data.roomId, agoraUid: user.publicId, speaker, expiresIn: TOKEN_TTL };
});

/** Shared music and karaoke. Only catalogue tracks whose licence an admin recorded can be played. */
export const roomMedia = call('roomMedia', z.discriminatedUnion('op', [
  z.object({ roomId: id, op: z.literal('playMusic'), trackId: id }).strict(),
  z.object({ roomId: id, op: z.literal('stopMusic') }).strict(),
  z.object({ roomId: id, op: z.literal('queue'), trackId: id }).strict(),
  z.object({ roomId: id, op: z.literal('unqueue'), entryId: id }).strict(),
  z.object({ roomId: id, op: z.literal('next') }).strict(),
  z.object({ roomId: id, op: z.literal('stopSong') }).strict(),
]), { limit: 30 }, async ({ uid, data, user, role }) => {
  const r = refs(data.roomId), queue = db.collection(`rooms/${data.roomId}/karaoke_queue`);
  const track = 'trackId' in data ? await db.doc(`music_tracks/${data.trackId}`).get() : null;
  if (track) need(track.exists && track.data()!.enabled && track.data()!.license, 'Track is not available.', 'not-found');
  await db.runTransaction(async (tx) => {
    const [rs, ss, ms] = await tx.getAll(r.room, r.seats, r.member(uid));
    const room = rs.data();
    if (!room) return fail('not-found', 'Room not found.');
    need(ms.exists, 'Join the room first.', 'permission-denied');
    const manager = canManage(room, uid, role);
    const seated = seatOf(ss.data()!.seats, uid) !== undefined;
    const t = track?.data();
    const song = () => ({ trackId: track!.id, title: t!.title, artist: t!.artist ?? '', url: t!.url, uid, name: user.displayName, startedAt: FieldValue.serverTimestamp() });
    switch (data.op) {
      case 'playMusic': need(manager && seated, 'Only a host on a seat can play music.', 'permission-denied'); tx.update(r.room, { music: song() }); break;
      case 'stopMusic': need(manager || room.music?.uid === uid, 'Only the host can do this.', 'permission-denied'); tx.update(r.room, { music: null }); break;
      case 'queue': {
        need(seated, 'Take a seat to sing.');
        const q = await tx.get(queue.limit(30));
        need(q.size < 30, 'The queue is full.');
        need(!q.docs.some((d) => d.data().uid === uid), 'You are already in the queue.', 'already-exists');
        tx.create(queue.doc(), { ...song(), startedAt: null, createdAt: FieldValue.serverTimestamp() }); break;
      }
      case 'unqueue': {
        const e = await tx.get(queue.doc(data.entryId));
        need(e.exists && (manager || e.data()!.uid === uid), 'Not allowed.', 'permission-denied');
        tx.delete(e.ref); break;
      }
      case 'next': {
        need(manager || room.karaoke?.uid === uid, 'Only the host can do this.', 'permission-denied');
        const q = await tx.get(queue.orderBy('createdAt').limit(1));
        if (q.empty) { tx.update(r.room, { karaoke: null }); break; }
        const { createdAt: _, ...e } = q.docs[0].data();
        tx.update(r.room, { karaoke: { ...e, startedAt: FieldValue.serverTimestamp() }, music: null });
        tx.delete(q.docs[0].ref); break;
      }
      case 'stopSong': need(manager || room.karaoke?.uid === uid, 'Only the host can do this.', 'permission-denied'); tx.update(r.room, { karaoke: null }); break;
    }
  });
  return { ok: true };
});


