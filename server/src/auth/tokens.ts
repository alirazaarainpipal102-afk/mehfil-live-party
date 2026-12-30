import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, jwtVerify, createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { CONFIG, type Config } from '../common/config.js';
import { AppError, unauthenticated } from '../common/errors.js';

export const ACCESS_SECONDS = 900;

@Injectable()
export class Tokens {
  private readonly key: Uint8Array;
  constructor(@Inject(CONFIG) config: Config) { this.key = new TextEncoder().encode(config.JWT_SECRET); }
  issue(userId: string, sessionId: string) {
    return new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId)
      .setIssuer('mehfil').setAudience('app').setIssuedAt().setExpirationTime(`${ACCESS_SECONDS}s`).sign(this.key);
  }
  async verify(jwt: string) {
    try {
      const { payload } = await jwtVerify(jwt, this.key, { issuer: 'mehfil', audience: 'app', algorithms: ['HS256'] });
      return { userId: payload.sub!, sessionId: payload.sid as string };
    } catch { throw unauthenticated('Your session has expired.'); }
  }
}

/** Checks Google ID tokens against Google's published keys. */
@Injectable()
export class GoogleVerifier {
  private readonly audience: string[];
  protected keys: JWTVerifyGetKey = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
  constructor(@Inject(CONFIG) config: Config) { this.audience = config.GOOGLE_CLIENT_IDS.split(',').map((s) => s.trim()).filter(Boolean); }
  get enabled() { return this.audience.length > 0; }
  async verify(idToken: string) {
    if (!this.enabled) throw new AppError(503, 'not_configured', 'Google sign-in is not set up yet.');
    try {
      const { payload } = await jwtVerify(idToken, this.keys, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: this.audience, algorithms: ['RS256'] });
      return { subject: payload.sub!, email: payload.email_verified === true ? String(payload.email) : null, name: typeof payload.name === 'string' ? payload.name : '' };
    } catch { throw unauthenticated('Google sign-in could not be verified.'); }
  }
}

export abstract class SmsSender {
  abstract readonly enabled: boolean;
  abstract sendCode(phone: string, code: string): Promise<void>;
}
@Injectable()
export class ConfiguredSms extends SmsSender {
  constructor(@Inject(CONFIG) private readonly config: Config) { super(); }
  get enabled() { return this.config.SMS_PROVIDER !== 'none'; }
  async sendCode(phone: string, code: string) {
    if (!this.enabled) throw new AppError(503, 'not_configured', 'Phone sign-in is not set up yet.');
    // Development only; config.ts refuses this provider in production.
    console.log(`[development] sign-in code for ${phone}: ${code}`);
  }
}
