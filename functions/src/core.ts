import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue, type Transaction, type DocumentData } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { defineBoolean, defineString, type defineSecret } from 'firebase-functions/params';
type SecretParam = ReturnType<typeof defineSecret>;
import { createHash } from 'node:crypto';
import { z } from 'zod';

if (!getApps().length) initializeApp();
export const db = getFirestore();
export const auth = getAuth();
export { FieldValue, Timestamp, HttpsError, z };
export type { Transaction, DocumentData };

export const REGION = 'asia-south1';
setGlobalOptions({ region: REGION, maxInstances: 20, memory: '256MiB' });

export const isEmulator = () => process.env.FUNCTIONS_EMULATOR === 'true' || !!process.env.FIRESTORE_EMULATOR_HOST;
const enforceAppCheck = defineBoolean('ENFORCE_APP_CHECK', { default: false });
export const bootstrapAdminEmail = defineString('BOOTSTRAP_ADMIN_EMAIL', { default: '' });

export type Role = 'user' | 'moderator' | 'admin';
export interface Ctx<T> { uid: string; data: T; user: DocumentData; role: Role; token: DocumentData }

export const fail = (code: ConstructorParameters<typeof HttpsError>[0], message: string): never => {
  throw new HttpsError(code, message);
};
export function need(cond: unknown, message: string, code: ConstructorParameters<typeof HttpsError>[0] = 'failed-precondition'): asserts cond {
  if (!cond) throw new HttpsError(code, message);
}

/** Document ids and uids: never allow path separators. */
export const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const requestId = z.string().min(8).max(64).regex(/^[A-Za-z0-9-]+$/);
export const text = (max: number, min = 0) => z.string().trim().min(min).max(max);
export const photoUrl = z.string().max(1000).refine(
  (u) => u === '' || /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com|lh3\.googleusercontent\.com|[a-z0-9-]+\.firebasestorage\.app)\//.test(u)
    || (isEmulator() && u.startsWith('http://')),
  'Images must be uploaded through the app');

interface Opts { limit?: number; windowSec?: number; roles?: Role[]; allowNoProfile?: boolean; allowBanned?: boolean; secrets?: SecretParam[] }

/** Fixed-window rate limiter, shared by every callable. */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const now = Date.now();
  const ref = db.doc(`rate_windows/${key}`);
  await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const fresh = !d || d.resetAt.toMillis() <= now;
    if (!fresh && d!.count >= limit) fail('resource-exhausted', 'Too many attempts. Please wait a moment.');
    tx.set(ref, fresh ? { count: 1, resetAt: Timestamp.fromMillis(now + windowSec * 1000) } : { count: d!.count + 1, resetAt: d!.resetAt });
  });
}

/**
 * Every client-callable operation goes through here:
 * authentication -> validation -> rate limit -> ban check -> role check -> handler.
 */
export function call<S extends z.ZodType, R>(name: string, schema: S, opts: Opts, handler: (c: Ctx<z.output<S>>) => Promise<R>) {
  return onCall({ enforceAppCheck, secrets: opts.secrets ?? [] }, async (req: CallableRequest) => {
    if (!req.auth) throw new HttpsError('unauthenticated', 'Please sign in.');
    const uid = req.auth.uid;
    const parsed = schema.safeParse(req.data ?? {});
    if (!parsed.success) {
      const i = parsed.error.issues[0];
      throw new HttpsError('invalid-argument', `${i.path.join('.') || 'input'}: ${i.message}`);
    }
    await rateLimit(`${name}_${uid}`, opts.limit ?? 30, opts.windowSec ?? 60);
    const user = (await db.doc(`users/${uid}`).get()).data();
    if (!user && !opts.allowNoProfile) throw new HttpsError('failed-precondition', 'Create your profile first.');
    if (user?.status === 'banned' && !opts.allowBanned) throw new HttpsError('permission-denied', 'This account is suspended.');
    // A role counts only when the signed claim and the server-owned profile agree, so revocation is immediate.
    const claimed = req.auth.token.role as Role | undefined;
    const role: Role = claimed && claimed === user?.role ? claimed : 'user';
    if (opts.roles && !opts.roles.includes(role)) throw new HttpsError('permission-denied', 'You are not allowed to do this.');
    return handler({ uid, data: parsed.data, user: user ?? {}, role, token: req.auth.token });
  });
}

/** Run a money-moving transaction exactly once per (uid, requestId); replays return the first result. */
export async function once<R extends object>(uid: string, reqId: string, op: string, fn: (tx: Transaction) => Promise<R>): Promise<R> {
  const ref = db.doc(`idempotency/${uid}_${reqId}`);
  return db.runTransaction(async (tx) => {
    const prev = (await tx.get(ref)).data();
    if (prev) {
      need(prev.op === op, 'Request id was already used.', 'already-exists');
      return prev.result as R;
    }
    const result = await fn(tx);
    tx.create(ref, { op, result, createdAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 30 * 864e5) });
    return result;
  });
}

export function audit(tx: Transaction | null, actor: string, action: string, target: string, detail: object = {}) {
  const ref = db.collection('audit_logs').doc();
  const doc = { actor, action, target, detail, at: FieldValue.serverTimestamp() };
  return tx ? void tx.set(ref, doc) : ref.set(doc);
}

export function notify(uid: string, type: string, title: string, data: object = {}) {
  return db.collection(`users/${uid}/notifications`).add({ type, title, data, read: false, createdAt: FieldValue.serverTimestamp() });
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const TZ = 'Asia/Karachi';
/** Pakistan-local calendar keys used for boards, tasks and salary months. */
export function periods(at = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(at);
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(d.getTime() - dow * 864e5).toISOString().slice(0, 10);
  return { day, week: `w${monday}`, month: day.slice(0, 7) };
}
export const pub = (u: DocumentData) => ({ name: u.displayName ?? '', photo: u.photoUrl ?? '', level: u.level ?? 1, vip: u.vipLevel ?? 0 });
