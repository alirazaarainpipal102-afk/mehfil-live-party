import { Inject, Injectable } from '@nestjs/common';
import { BLOCKED, type Client } from '../common/access.js';
import { CONFIG, type Config } from '../common/config.js';
import { digits, hmac, same, sha256, token } from '../common/crypto.js';
import { Db, type Sql } from '../common/db.js';
import { AppError, bad, conflict, forbidden, unauthenticated } from '../common/errors.js';
import { Limiter } from '../common/limiter.js';
import { forget } from '../social/forget.js';
import { ACCESS_SECONDS, GoogleVerifier, SmsSender, Tokens } from './tokens.js';

export interface Device { deviceId: string; deviceName: string }
const REFRESH_DAYS = 60;

@Injectable()
export class AuthService {
  constructor(
    @Inject(Db) private readonly db: Db, @Inject(CONFIG) private readonly config: Config, @Inject(Limiter) private readonly limiter: Limiter,
    @Inject(Tokens) private readonly tokens: Tokens, @Inject(GoogleVerifier) private readonly googleVerifier: GoogleVerifier, @Inject(SmsSender) private readonly sms: SmsSender,
  ) {}

  methods() { return { phone: this.sms.enabled || this.config.TEST_PHONES.size > 0, google: this.googleVerifier.enabled }; }

  async requestCode(phone: string, client: Client) {
    const fixed = this.config.TEST_PHONES.get(phone);
    if (!fixed && !this.sms.enabled) throw new AppError(503, 'not_configured', 'Phone sign-in is not set up yet.');
    await this.limiter.hit(`otp:ip:${client.ip}`, 20, 3600);
    await this.limiter.hit(`otp:minute:${phone}`, 1, 60);
    await this.limiter.hit(`otp:day:${phone}`, 8, 86400);
    const code = fixed ?? digits(6);
    await this.db.query(`INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES ($1, $2, now() + interval '5 minutes')`, [phone, hmac(this.config.OTP_SECRET, `${phone}:${code}`)]);
    if (!fixed) await this.sms.sendCode(phone, code);
    return { expiresInSeconds: 300 };
  }

  async verifyCode(phone: string, code: string, device: Device, client: Client) {
    await this.limiter.hit(`otpv:ip:${client.ip}`, 60, 3600);
    // Counted and committed before comparing, so parallel guesses cannot exceed five.
    const row = await this.db.one(
      `UPDATE otp_codes SET attempts = attempts + 1
       WHERE id = (SELECT id FROM otp_codes WHERE phone = $1 ORDER BY created_at DESC LIMIT 1) AND consumed_at IS NULL AND expires_at > now() AND attempts < 5
       RETURNING id, code_hash`, [phone]);
    if (!row || !same(row.code_hash, hmac(this.config.OTP_SECRET, `${phone}:${code}`))) throw bad('wrong_code', 'The code is wrong or has expired.');
    return this.db.tx(async (tx) => {
      const used = await tx.one('UPDATE otp_codes SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL RETURNING id', [row.id]);
      if (!used) throw bad('wrong_code', 'The code is wrong or has expired.');
      let user = await tx.one('SELECT id FROM users WHERE phone = $1', [phone]);
      const isNew = !user;
      user ??= await this.createUser(tx, { phone });
      return this.startSession(tx, user.id, isNew, device, client);
    });
  }

  async google(idToken: string, device: Device, client: Client) {
    await this.limiter.hit(`google:ip:${client.ip}`, 60, 3600);
    const g = await this.googleVerifier.verify(idToken);
    return this.db.tx(async (tx) => {
      // Serialises two first sign-ins of the same Google account.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended('google:' || $1, 0))`, [g.subject]);
      let user = await tx.one(`SELECT user_id AS id FROM user_identities WHERE provider = 'google' AND subject = $1`, [g.subject]);
      const isNew = !user;
      if (!user) {
        user = await this.createUser(tx, { email: g.email, name: g.name });
        await tx.query(`INSERT INTO user_identities (provider, subject, user_id) VALUES ('google', $1, $2)`, [g.subject, user.id]);
      }
      return this.startSession(tx, user.id, isNew, device, client);
    });
  }

  private async createUser(tx: Sql, u: { phone?: string; email?: string | null; name?: string }) {
    const user = (await tx.one(
      `WITH n AS (SELECT nextval('user_public_id_seq') AS id)
       INSERT INTO users (public_id, username, phone, email) SELECT id, 'user' || id, $1, $2 FROM n RETURNING id, username`, [u.phone ?? null, u.email ?? null]))!;
    await tx.query('INSERT INTO profiles (user_id, display_name) VALUES ($1, $2)', [user.id, (u.name ?? '').trim().slice(0, 40) || user.username]);
    return user;
  }

  private async startSession(tx: Sql, userId: string, isNew: boolean, d: Device, client: Client) {
    const u = (await tx.one(`SELECT ${BLOCKED} AS blocked, status_until FROM users u WHERE id = $1`, [userId]))!;
    if (u.blocked) throw forbidden('account_blocked', u.status_until ? `This account is blocked until ${u.status_until.toISOString()}.` : 'This account is blocked.');
    // One session per device.
    await tx.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'replaced' WHERE user_id = $1 AND device_id = $2 AND revoked_at IS NULL`, [userId, d.deviceId]);
    const refresh = token();
    const s = (await tx.one(
      `INSERT INTO sessions (user_id, device_id, device_name, ip, refresh_hash, expires_at) VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6)) RETURNING id`,
      [userId, d.deviceId, d.deviceName, client.ip, sha256(refresh), REFRESH_DAYS]))!;
    return this.pair(userId, s.id, refresh, isNew);
  }
  private async pair(userId: string, sessionId: string, refreshToken: string, isNew = false) {
    return { accessToken: await this.tokens.issue(userId, sessionId), expiresInSeconds: ACCESS_SECONDS, refreshToken, userId, isNew };
  }

  /** Each refresh token works once. An old one coming back later means it was copied, so the session ends. */
  async refresh(refreshToken: string, client: Client) {
    await this.limiter.hit(`refresh:ip:${client.ip}`, 300, 3600);
    const h = sha256(refreshToken), next = token();
    const s = await this.db.one(
      `UPDATE sessions s SET previous_refresh_hash = $1, refresh_hash = $2, last_used_at = now(), ip = $3, expires_at = now() + make_interval(days => $4)
       FROM users u WHERE u.id = s.user_id AND NOT ${BLOCKED} AND s.revoked_at IS NULL AND s.expires_at > now()
         -- The reply to a refresh can be lost on a weak network: the old token may be retried for one minute.
         AND (s.refresh_hash = $1 OR (s.previous_refresh_hash = $1 AND s.last_used_at > now() - interval '1 minute'))
       RETURNING s.id, s.user_id`, [h, sha256(next), client.ip, REFRESH_DAYS]);
    if (s) return this.pair(s.user_id, s.id, next);
    await this.db.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'refresh token reused' WHERE previous_refresh_hash = $1 AND revoked_at IS NULL`, [h]);
    throw unauthenticated('Please sign in again.');
  }

  async signOut(userId: string, sessionId: string) {
    await this.db.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'signed out' WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`, [sessionId, userId]);
  }

  /** Removes personal data and access. Ledger rows stay, as financial records must. */
  async deleteAccount(userId: string) {
    await this.db.tx(async (tx) => {
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const open = await tx.one(`SELECT 1 FROM accounts WHERE user_id = $1 AND kind = 'reserved_withdrawal' AND balance > 0`, [userId]);
      if (open) throw conflict('withdrawal_open', 'Finish or cancel your withdrawal first.');
      if (await tx.one(`SELECT 1 FROM recharge_orders WHERE user_id = $1 AND status = 'under_review'`, [userId])) throw conflict('recharge_open', 'Your payment is still being checked. Please wait for the result first.');
      if (await tx.one(`SELECT 1 FROM withdrawals WHERE seller_id = $1 AND (status IN ('pending','under_review','approved','processing') OR (status = 'completed' AND settlement_id IS NULL))`, [userId])) throw conflict('seller_open', 'Finish your seller payouts and settlements first.');
      await tx.query(`UPDATE sellers SET status = 'suspended', decision_reason = 'Account deleted', contact = '' WHERE user_id = $1`, [userId]);
      await forget(tx, userId);
      await tx.query(`UPDATE users SET status = 'deleted', status_until = NULL, username = 'deleted_' || public_id, phone = NULL, email = NULL WHERE id = $1`, [userId]);
      await tx.query(`UPDATE profiles SET display_name = 'Deleted user', bio = '', photo_url = '', cover_url = '', country = NULL, gender = NULL, birth_date = NULL WHERE user_id = $1`, [userId]);
      await tx.query('DELETE FROM pictures WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM user_identities WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM push_devices WHERE user_id = $1', [userId]);
      await tx.query('DELETE FROM notifications WHERE user_id = $1', [userId]);
      await tx.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'account deleted' WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    });
  }
}
