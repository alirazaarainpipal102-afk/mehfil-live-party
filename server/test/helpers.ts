import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { SmsSender, GoogleVerifier } from '../src/auth/tokens.js';
import { AdminAuthService } from '../src/admin/admin-auth.js';
import { loadConfig, type Config } from '../src/common/config.js';
import { totp, totpStep } from '../src/common/crypto.js';
import { Db } from '../src/common/db.js';
import { Limiter } from '../src/common/limiter.js';
import { PushSender, type PushDevice, type PushMessage, type PushResult } from '../src/notifications/push.js';
import { PlayStore, type PlayPurchase } from '../src/money/play.js';
import { migrate } from '../src/common/migrate.js';
import { readFile } from 'node:fs/promises';

// A throwaway database on the server TEST_DATABASE_URL points to (an owner account).
const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
export const PASSWORD = 'correct horse battery';

class TestSms extends SmsSender {
  enabled = true;
  codes = new Map<string, string>();
  async sendCode(phone: string, code: string) { this.codes.set(phone, code); }
}

export class TestPush extends PushSender {
  enabled = true;
  sent: { device: string; title: string; data: Record<string, unknown> }[] = [];
  /** What the push service answers for a device; "sent" unless set. */
  answers = new Map<string, PushResult>();
  async send(d: PushDevice, m: PushMessage) { this.sent.push({ device: d.id, title: m.title, data: m.data }); return this.answers.get(d.id) ?? 'sent'; }
}

/** Google Play as the tests want it to answer. */
export class TestPlay extends PlayStore {
  enabled = false;
  down = false;
  purchases = new Map<string, PlayPurchase & { productId: string }>();
  consumed: string[] = [];
  refunded: string[] = [];
  private check() { if (this.down) throw new Error('unreachable'); }
  async purchase(productId: string, token: string) { this.check(); const p = this.purchases.get(token); return p?.productId === productId ? p : null; }
  async consume(_: string, token: string) { this.check(); this.consumed.push(token); }
  async voided() { this.check(); return this.refunded; }
}

export async function setup(google?: (c: Config) => GoogleVerifier) {
  const name = `mehfil_test_${randomUUID().slice(0, 8)}`;
  const root = new pg.Client({ connectionString: ADMIN_URL });
  await root.connect();
  await root.query(`CREATE DATABASE ${name}`);
  const owner = new URL(ADMIN_URL); owner.pathname = name;
  await migrate(owner.href);
  // The server under test uses the restricted role, exactly as in production.
  const o = new pg.Client({ connectionString: owner.href });
  await o.connect();
  await root.query(`DO $$ BEGIN CREATE ROLE mehfil_app LOGIN PASSWORD 'test'; EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
  const grants = (await readFile(new URL('../../sql/app_role.sql', import.meta.url), 'utf8')).replace(/^CREATE ROLE.*$/m, '');
  await o.query(grants);
  const url = new URL(owner); url.username = 'mehfil_app'; url.password = 'test';
  const config = loadConfig({
    NODE_ENV: 'test', DATABASE_URL: url.href, REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/9', JWT_SECRET: 'j'.repeat(40), OTP_SECRET: 'o'.repeat(40),
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'), GOOGLE_CLIENT_IDS: 'test-client', TEST_PHONES: '+923009999999=482913',
  });
  const sms = new TestSms(), push = new TestPush(), play = new TestPlay();
  const app = await createApp(config, { sms, push, play, google: google?.(config) });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await app.get(Limiter).redis.flushdb();
  const db = app.get(Db);
  return {
    app, db, sms, push, play, owner: o, ownerUrl: owner.href,
    async close() { await app.close(); await o.end(); await root.query(`DROP DATABASE ${name} WITH (FORCE)`); await root.end(); },
  };
}
export type T = Awaited<ReturnType<typeof setup>>;

export async function http(app: NestFastifyApplication, method: string, url: string, o: { body?: object; token?: string; cookie?: string; headers?: Record<string, string> } = {}) {
  const r = await app.inject({
    method: method as 'GET', url, payload: o.body,
    headers: { ...(o.token && { authorization: `Bearer ${o.token}` }), ...(o.cookie && { cookie: o.cookie, 'x-mehfil-admin': '1' }), ...o.headers },
  });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, cookie: r.cookies[0] ? `${r.cookies[0].name}=${r.cookies[0].value}` : '', raw: r };
}

let n = 0;
export async function newUser(t: T) {
  const phone = `+92300${String(1000000 + ++n)}`, deviceId = `device-${randomUUID()}`;
  await http(t.app, 'POST', '/v1/auth/otp/request', { body: { phone } });
  const r = await http(t.app, 'POST', '/v1/auth/otp/verify', { body: { phone, code: t.sms.codes.get(phone), deviceId } });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return { ...(r.body as { userId: string; accessToken: string; refreshToken: string; isNew: boolean }), phone, deviceId };
}

/** Moves the "last used code" back, standing in for waiting 30 seconds between codes. */
export const nextCode = async (t: T, adminId: string, secret: string) => {
  await t.owner.query('UPDATE admin_accounts SET mfa_last_step = 0 WHERE id = $1', [adminId]);
  return totp(secret, totpStep());
};
export async function newAdmin(t: T, roles: string[]) {
  const email = `a${++n}@example.com`, auth = t.app.get(AdminAuthService);
  const { id, link } = await t.db.tx(async (tx) => {
    const a = (await tx.one('INSERT INTO admin_accounts (email, name) VALUES ($1, $2) RETURNING id', [email, `Admin ${n}`]))!;
    await tx.query('INSERT INTO admin_account_roles (admin_id, role_key) SELECT $1, unnest($2::text[])', [a.id, roles]);
    return { id: a.id as string, link: await auth.setupLink(tx, a.id, { resetMfa: false }) };
  });
  await http(t.app, 'POST', '/v1/admin/auth/setup', { body: { token: link.split('#')[1], password: PASSWORD } });
  const login = await http(t.app, 'POST', '/v1/admin/auth/login', { body: { email, password: PASSWORD } });
  const enrol = await http(t.app, 'POST', '/v1/admin/auth/mfa/enrol', { cookie: login.cookie, body: {} });
  const verify = await http(t.app, 'POST', '/v1/admin/auth/mfa/verify', { cookie: login.cookie, body: { code: totp(enrol.body.secret, totpStep()) } });
  if (verify.status !== 200) throw new Error(JSON.stringify(verify.body));
  return { id, email, secret: enrol.body.secret as string, cookie: verify.cookie, before: login.cookie, recovery: verify.body.recoveryCodes as string[] };
}
