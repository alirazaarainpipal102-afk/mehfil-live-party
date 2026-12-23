import { beforeAll, describe, expect, it } from 'vitest';
import { as, db, denied, get, reconciles, rid, room, settings, Timestamp, user } from './helpers.js';
import { sweepPresence } from '../../src/admin.js';
beforeAll(() => settings());
const seats = async (r: string) => (await get(`room_seats/${r}`)).seats;

describe('identity', () => {
  it('creates one profile, unique usernames, no wallet edits', async () => {
    const a = await user(), b = await user();
    await Promise.all([1, 2, 3].map(() => as(a)('bootstrapUser')));
    const name = `ali${Date.now() % 1e9}`;
    await as(a)('updateProfile', { username: name }); await denied(as(b)('updateProfile', { username: name.toUpperCase() }), /taken/);
    await denied(as(a)('updateProfile', { coins: 5 }), /nrecognized/); await denied(as(a)('updateProfile', { photoUrl: 'https://evil.example/x.png' }), /uploaded/);
    await denied(as(null)('createRoom'), /sign in/);
  });
  it('banned users are refused', async () => { const a = await user(); await db.doc(`users/${a}`).update({ status: 'banned' }); await denied(as(a)('spinWheel'), /suspended/); });
  it('rate limits', async () => {
    const a = await user(); const r = await Promise.allSettled(Array.from({ length: 8 }, () => as(a)('spinWheel')));
    expect(r.some((x) => x.status === 'rejected' && /Too many/.test(String(x.reason)))).toBe(true);
  });
});

describe('rooms', () => {
  it('password, private and invites', async () => {
    const h = await user(), g = await user(), h2 = await user();
    const p = await room(h, { type: 'password', password: 'secret1' });
    await denied(as(g)('joinRoom', { roomId: p }), /Wrong/); await denied(as(g)('joinRoom', { roomId: p, password: 'nope' }), /Wrong/);
    await as(g)('joinRoom', { roomId: p, password: 'secret1' }); expect((await get(`rooms/${p}`)).onlineCount).toBe(2);
    expect(JSON.stringify(await get(`rooms/${p}`))).not.toMatch(/secret1|hash/);
    await denied(as(h)('createRoom', { title: 'Again', category: 'music', type: 'public', seatCount: 8 }), /already have/);
    const v = await room(h2, { type: 'private' }); await denied(as(g)('joinRoom', { roomId: v }), /invite-only/);
    await as(h2)('roomModeration', { roomId: v, targetUid: g, op: 'invite' }); await as(g)('joinRoom', { roomId: v });
    expect((await get(`rooms/${p}`)).onlineCount).toBe(1); // joining another room leaves the first
  });
  it('seats: race, locks, invites, mutes and tokens', async () => {
    const h = await user(), a = await user(), b = await user(), r = await room(h);
    for (const u of [a, b]) await as(u)('joinRoom', { roomId: r });
    const s = (who: string, op: string, o = {}) => as(who)('seatAction', { roomId: r, op, ...o });
    expect((await seats(r))[0].uid).toBe(h);
    const race = await Promise.allSettled([s(a, 'take', { index: 3 }), s(b, 'take', { index: 3 })]);
    expect(race.filter((x) => x.status === 'fulfilled').length).toBe(1);
    const on = (await seats(r))[3].uid, off = on === a ? b : a;
    expect(await as(on)('agoraToken', { roomId: r })).toMatchObject({ speaker: true, expiresIn: 900 });
    expect((await as(off)('agoraToken', { roomId: r })).speaker).toBe(false);
    await denied(s(off, 'take', { index: 0 }), /taken/); await denied(s(off, 'lock', { index: 4, locked: true }), /Only the host/);
    await s(h, 'lock', { index: 4, locked: true }); await denied(s(off, 'take', { index: 4 }), /locked/);
    await s(h, 'invite', { targetUid: off, index: 4 }); await s(off, 'take', { index: 4 });
    await s(h, 'hostMute', { targetUid: on, muted: true }); await denied(s(on, 'mute', { muted: false }), /host muted/);
    await s(on, 'take', { index: 6 }); expect((await seats(r))[6]).toMatchObject({ uid: on, hostMuted: true }); expect((await seats(r))[3].uid).toBeUndefined();
    await denied(s(on, 'remove', { targetUid: h }), /Only the host/);
    await as(h)('roomModeration', { roomId: r, targetUid: on, op: 'ban' });
    expect((await seats(r))[6].uid).toBeUndefined(); await denied(as(on)('joinRoom', { roomId: r }), /removed/); await denied(as(on)('agoraToken', { roomId: r }), /Join the room/);
  });
  it('co-host limits and seat upgrades by level', async () => {
    const h = await user(), c = await user(), r = await room(h); await as(c)('joinRoom', { roomId: r });
    await as(h)('roomModeration', { roomId: r, targetUid: c, op: 'cohost' });
    await as(c)('updateRoom', { roomId: r, announcement: 'Welcome' }); await denied(as(c)('updateRoom', { roomId: r, close: true }), /Only the host/);
    await denied(as(c)('roomModeration', { roomId: r, targetUid: h, op: 'kick' }), /cannot be changed/);
    await denied(as(h)('updateRoom', { roomId: r, seatCount: 30 }), /higher room level/);
    await db.doc(`rooms/${r}`).update({ level: 10 }); await as(h)('updateRoom', { roomId: r, seatCount: 30 });
    expect(Object.keys(await seats(r)).length).toBe(30);
  });
  it('sweeper clears only stale members and credits seat time', async () => {
    const h = await user(), r = await room(h), old = Timestamp.fromMillis(Date.now() - 600_000);
    await db.doc(`room_members/${r}/members/${h}`).update({ lastSeen: old });
    await db.doc(`room_seats/${r}`).update({ 'seats.0.seatedAt': Timestamp.fromMillis(Date.now() - 600_000 - 30.5 * 60_000) });
    await sweepPresence();
    expect(await get(`rooms/${r}`)).toMatchObject({ onlineCount: 0, status: 'live' });
    expect((await db.collection('host_stats').where('uid', '==', h).get()).docs[0].data().minutes).toBe(30);
  });
  it('only licensed tracks can be played', async () => {
    const h = await user(), r = await room(h), t = `t${Date.now()}`;
    await db.doc(`music_tracks/${t}`).set({ title: 'X', url: 'https://x.y/z', license: '', enabled: true });
    await denied(as(h)('roomMedia', { roomId: r, op: 'playMusic', trackId: t }), /not available/);
    await db.doc(`music_tracks/${t}`).update({ license: 'CC0' });
    await as(h)('roomMedia', { roomId: r, op: 'queue', trackId: t }); await as(h)('roomMedia', { roomId: r, op: 'next' });
    expect((await get(`rooms/${r}`)).karaoke.title).toBe('X');
  });
});

describe('social, family, games', () => {
  it('friends and follows', async () => {
    const a = await user(), b = await user(), f = (u: string, t: string, op: string) => as(u)('friendAction', { targetUid: t, op });
    await f(a, b, 'request'); await denied(f(a, b, 'accept'), /No request/); expect((await f(b, a, 'accept')).status).toBe('accepted');
    await as(a)('toggleFollow', { targetUid: b }); expect((await get(`users/${b}`)).followers).toBe(1);
    await as(a)('toggleFollow', { targetUid: b }); expect((await get(`users/${b}`)).followers).toBe(0);
    await db.doc(`users/${b}/blocks/${a}`).set({ name: 'x' }); await denied(as(a)('toggleFollow', { targetUid: b }), /cannot follow/);
  });
  it('family lifecycle with costs and weekly reward', async () => {
    await settings({ familyWeeklyGoal: 1 });
    const o = await user({ coins: 20_000_000 }), m = await user(), tag = `T${Date.now() % 10000}`;
    const { familyId } = await as(o)('createFamily', { name: 'Lions', tag, requestId: rid() });
    const act = (u: string, op: string, x = {}) => as(u)('familyAction', { op, familyId, ...x });
    await act(m, 'request'); await denied(act(m, 'accept', { targetUid: m }), /Not allowed/); await act(o, 'accept', { targetUid: m });
    expect((await get(`families/${familyId}`)).memberCount).toBe(2);
    await denied(act(o, 'leave'), /Remove all/); await denied(act(o, 'claim'), /weekly goal/);
    await db.doc('gifts/rose2').set({ name: 'R', nameUr: 'R', price: 1_000_000, enabled: true, effect: 'float' });
    const r = await room(m); await as(o)('joinRoom', { roomId: r });
    await as(o)('sendGift', { roomId: r, giftId: 'rose2', count: 1, receivers: [m], requestId: rid() });
    await act(o, 'claim'); await denied(act(o, 'claim'), /Already/); await denied(act(m, 'claim'), /Contribute/);
    expect((await reconciles(o, { coins: 20_000_000 })).points).toBe(500);
    await act(o, 'event', { title: 'Mushaira night', startsAt: Date.now() + 1e6 }); await act(m, 'leave');
    expect((await get(`users/${m}`)).familyId).toBeNull();
  });
  it('games keep hands private and enforce turns and timeouts', async () => {
    const a = await user(), b = await user(), x = await user();
    const { gameId } = await as(a)('createGame', { kind: 'cards' }); const act = (u: string, op: string, move?: object) => as(u)('gameAction', { gameId, op, ...(move ? { move } : {}) });
    await denied(act(a, 'start'), /At least 2/); await act(b, 'join'); await denied(act(b, 'start'), /creator/); await act(a, 'start');
    await denied(act(x, 'join'), /started/); await denied(act(x, 'move', { t: 'draw' }), /not in this game/); await denied(act(b, 'move', { t: 'draw' }), /not your turn/);
    const g = await get(`games/${gameId}`); expect(g.state.counts).toEqual([7, 7]); expect(JSON.stringify(g)).not.toContain('hands');
    expect((await get(`games/${gameId}/hands/${a}`)).items.length).toBe(7);
    await denied(act(b, 'timeout'), /wait/); await db.doc(`games/${gameId}`).update({ deadline: Timestamp.fromMillis(1) }); await act(b, 'timeout');
    await act(a, 'leave'); expect(await get(`games/${gameId}`)).toMatchObject({ status: 'finished', state: { winner: b } });
  });
});
