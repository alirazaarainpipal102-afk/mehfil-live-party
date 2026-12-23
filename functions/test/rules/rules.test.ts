import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';

let env: RulesTestEnvironment;
const as = (uid: string, role?: string) => env.authenticatedContext(uid, role ? { role } : {}).firestore() as unknown as Firestore;
const U = (over = {}) => ({ displayName: 'A', photoUrl: '', level: 1, vipLevel: 0, status: 'active', role: 'user', ...over });
beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { rules: readFileSync('../firestore.rules', 'utf8') } }); });
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore() as unknown as Firestore, put = (p: string, v: object) => setDoc(doc(d, p), v);
    await Promise.all([
      put('users/a', U()), put('users/b', U()), put('users/x', U()), put('users/bad', U({ status: 'banned' })), put('users/boss', U({ role: 'admin' })), put('users/ex', U({ role: 'user' })),
      put('wallets/a', { coins: 5 }), put('transactions/t', { uid: 'a', amount: 5 }), put('withdrawal_requests/w', { uid: 'a', sellerId: 'b', status: 'pending_admin' }),
      put('rooms/pub', { type: 'public', status: 'live', hostId: 'b' }), put('rooms/priv', { type: 'private', status: 'live', hostId: 'b' }),
      put('rooms/pub/private/secret', { hash: 'h' }), put('room_seats/pub', { seats: {} }), put('room_members/pub/members/a', { uid: 'a', lastSeen: 1, level: 1 }), put('room_members/pub/members/bad', { uid: 'bad' }),
      put('messages/a_b', { users: ['a', 'b'], unread: { a: 2, b: 1 } }), put('moments/h', { uid: 'b', hidden: true }), put('games/g', { uids: ['a', 'b'] }), put('games/g/hands/a', { items: [] }), put('games/g/secret/state', { json: '' }),
      put('seller_applications/a', { whatsapp: '1' }), put('music_tracks/m', { enabled: true }),
    ]);
  });
});
/** Writes the way the app does: content + pacing document in one batch. */
const paced = (d: Firestore, uid: string, path: string, data: object) => { const b = writeBatch(d), r = doc(collection(d, path)); b.set(r, { uid, createdAt: serverTimestamp(), ...data }); b.set(doc(d, `rate_limits/${uid}`), { at: serverTimestamp() }); return b.commit(); };
const chat = (o = {}) => ({ type: 'text', name: 'A', photo: '', level: 1, vip: 0, text: 'salam', ...o });

describe('money is server-only', () => {
  it('no client, not even an admin, can write balances or statuses', async () => {
    for (const d of [as('a'), as('boss', 'admin')]) for (const [p, v] of [['wallets/a', { coins: 1e9 }], ['transactions/n', { uid: 'a' }], ['withdrawal_requests/w', { status: 'completed' }], ['payments/p', { status: 'paid' }],
      ['users/a', { level: 99, role: 'admin' }], ['coin_requests/c', {}], ['coin_sellers/a', {}], ['app_settings/public', {}], ['gifts/g', {}], ['rooms/pub', { level: 9 }], ['room_seats/pub', {}], ['leaderboards/x/entries/a', { score: 1 }], ['host_stats/a', {}], ['idempotency/a', {}], ['games/g', {}]] as const)
      await assertFails(setDoc(doc(d, p), v, { merge: true }));
    await assertFails(deleteDoc(doc(as('a'), 'wallets/a')));
  });
  it('financial records are visible only to their parties and admins', async () => {
    await assertSucceeds(getDoc(doc(as('a'), 'wallets/a'))); await assertFails(getDoc(doc(as('b'), 'wallets/a')));
    await assertSucceeds(getDocs(query(collection(as('a'), 'transactions'), where('uid', '==', 'a')))); await assertFails(getDocs(collection(as('b'), 'transactions')));
    await assertSucceeds(getDoc(doc(as('b'), 'withdrawal_requests/w'))); await assertFails(getDoc(doc(as('x'), 'withdrawal_requests/w')));
    await assertSucceeds(getDoc(doc(as('boss', 'admin'), 'wallets/a'))); await assertFails(getDoc(doc(as('ex', 'admin'), 'wallets/a')));
    await assertFails(getDoc(doc(as('x'), 'seller_applications/a'))); await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'users/a')));
  });
});
describe('rooms and chat', () => {
  it('lists public rooms, protects private rooms and secrets', async () => {
    const d = as('a'), r = collection(d, 'rooms');
    await assertSucceeds(getDocs(query(r, where('status', '==', 'live'), where('type', 'in', ['public', 'password'])))); await assertFails(getDocs(r));
    await assertFails(getDoc(doc(d, 'rooms/priv'))); await assertSucceeds(getDoc(doc(as('b'), 'rooms/priv')));
    await assertFails(getDoc(doc(d, 'rooms/pub/private/secret'))); await assertFails(getDoc(doc(as('b'), 'rooms/pub/private/secret')));
    await assertSucceeds(getDoc(doc(d, 'room_seats/pub'))); await assertFails(getDoc(doc(as('x'), 'room_seats/pub')));
  });
  it('members chat with their real identity at a limited pace', async () => {
    const p = 'rooms/pub/messages';
    await assertSucceeds(paced(as('a'), 'a', p, chat())); await assertFails(paced(as('a'), 'a', p, chat()));
    await assertFails(paced(as('x'), 'x', p, chat())); await assertFails(paced(as('bad'), 'bad', p, chat()));
  });
  it('rejects forged messages', async () => {
    const p = 'rooms/pub/messages';
    for (const o of [{ type: 'gift' }, { name: 'Admin' }, { level: 99 }, { uid: 'b' }, { text: 'x'.repeat(501) }, { extra: 1 }]) await assertFails(paced(as('a'), 'a', p, chat(o)));
    await assertFails(setDoc(doc(as('a'), `${p}/nolimit`), { uid: 'a', createdAt: serverTimestamp(), ...chat() }));
  });
  it('heartbeat only', async () => {
    const m = doc(as('a'), 'room_members/pub/members/a');
    await assertSucceeds(updateDoc(m, { lastSeen: serverTimestamp() })); await assertFails(updateDoc(m, { level: 50 }));
  });
});
describe('private messages, moments, games, reports', () => {
  it('only the pair can read, blocks stop delivery', async () => {
    const p = 'messages/a_b/items', t = { type: 'text', text: 'hi' };
    await assertSucceeds(paced(as('a'), 'a', p, t)); await assertFails(paced(as('x'), 'x', p, t)); await assertFails(getDocs(collection(as('x'), p)));
    await assertSucceeds(getDocs(query(collection(as('a'), 'messages'), where('users', 'array-contains', 'a'), orderBy('updatedAt'))));
    await assertSucceeds(setDoc(doc(as('b'), 'users/b/blocks/a'), { name: 'A' }));
    await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore() as unknown as Firestore, 'rate_limits/a')));
    await assertFails(paced(as('a'), 'a', p, t)); await assertFails(paced(as('b'), 'b', 'messages/b_a/items', t));
  });
  it('clears only my own unread counter', async () => {
    await assertSucceeds(updateDoc(doc(as('a'), 'messages/a_b'), { 'unread.a': 0 })); await assertFails(updateDoc(doc(as('a'), 'messages/a_b'), { 'unread.b': 0 })); await assertFails(updateDoc(doc(as('a'), 'messages/a_b'), { last: 'x' }));
  });
  it('moments cannot start with fake likes; hidden ones stay hidden', async () => {
    const m = { name: 'A', photo: '', text: 'hello', imageUrl: '', likes: 0, comments: 0, hidden: false };
    await assertFails(paced(as('a'), 'a', 'moments', { ...m, likes: 900 })); await assertSucceeds(paced(as('a'), 'a', 'moments', m)); await assertFails(getDoc(doc(as('a'), 'moments/h')));
    await assertSucceeds(getDocs(query(collection(as('a'), 'moments'), where('hidden', '==', false))));
  });
  it('game hands and decks are private; reports are staff-only', async () => {
    await assertSucceeds(getDoc(doc(as('a'), 'games/g/hands/a'))); await assertFails(getDoc(doc(as('b'), 'games/g/hands/a'))); await assertFails(getDoc(doc(as('a'), 'games/g/secret/state')));
    await assertSucceeds(paced(as('a'), 'a', 'reports', { kind: 'user', targetId: 'b', reason: 'spam', detail: '', status: 'open' })); await assertFails(getDocs(collection(as('a'), 'reports'))); await assertSucceeds(getDocs(collection(as('boss', 'admin'), 'reports')));
    await assertSucceeds(getDocs(query(collection(as('a'), 'music_tracks'), where('enabled', '==', true))));
  });
});
