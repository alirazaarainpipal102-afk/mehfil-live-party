process.env.AGORA_APP_ID = 'a'.repeat(32); process.env.AGORA_APP_CERTIFICATE = 'b'.repeat(32);
process.env.JAZZCASH_INTEGRITY_SALT = 'salt123';
import { expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import * as fns from '../../src/index.js';
import { db, Timestamp } from '../../src/core.js';
import { defaults, type Settings } from '../../src/settings.js';
export { db, fns, defaults, Timestamp };

type Fn = keyof typeof fns;
const roles = new Map<string, string>();
/** Runs the real callable handler exactly as the platform would, minus HTTP. */
export const as = (uid: string | null, extra: object = {}) => (name: Fn, data: object = {}) =>
  (fns[name] as unknown as { run: (r: object) => Promise<any> }).run({ data, auth: uid ? { uid, token: { role: roles.get(uid), ...extra } } : undefined, rawRequest: {} });
export const rid = () => randomUUID();
export const get = async (p: string) => (await db.doc(p).get()).data() as any;
export const denied = (p: Promise<unknown>, msg: RegExp) => expect(p).rejects.toThrow(msg);
let n = 0;
export async function user(opts: { coins?: number; role?: string; diamonds?: number; ageDays?: number } = {}) {
  const uid = `u${Date.now().toString(36)}${n++}`;
  if (opts.role) roles.set(uid, opts.role);
  await as(uid)('bootstrapUser', { displayName: `User ${n}` });
  await db.doc(`users/${uid}`).update({ role: opts.role ?? 'user', createdAt: Timestamp.fromMillis(Date.now() - (opts.ageDays ?? 60) * 864e5) });
  await db.doc(`wallets/${uid}`).update({ coins: opts.coins ?? 0, diamonds: opts.diamonds ?? 0 });
  return uid;
}
export const settings = (p: Partial<Settings> = {}) => db.doc('app_settings/public').set({ ...defaults, ...p });
/** Every balance must equal its starting amount plus the sum of its ledger rows. */
export async function reconciles(uid: string, start: { coins?: number; diamonds?: number } = {}) {
  const w = await get(`wallets/${uid}`);
  const rows = (await db.collection('transactions').where('uid', '==', uid).get()).docs.map((d) => d.data());
  for (const c of ['coins', 'diamonds', 'points', 'heldCoins', 'heldDiamonds'] as const)
    expect(rows.filter((r) => r.currency === c).reduce((a, r) => a + r.amount, (start as any)[c] ?? 0), `${uid} ${c}`).toBe(w[c]);
  return w;
}
export async function room(host: string, extra: object = {}) {
  const { roomId } = await as(host)('createRoom', { title: 'Test room', category: 'music', type: 'public', seatCount: 8, ...extra });
  await as(host)('joinRoom', { roomId });
  return roomId as string;
}
