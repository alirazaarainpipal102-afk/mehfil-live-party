import { Inject, Injectable } from '@nestjs/common';
import { SignJWT, importPKCS8 } from 'jose';
import { CONFIG, type Config } from '../common/config.js';

export interface PushDevice { id: string; idType: 'fid' | 'token' }
export interface PushMessage { id: number; title: string; body: string; kind: string; data: Record<string, unknown> }
/** gone: the app was removed from that phone, so forget the device. retry: a temporary fault. */
export type PushResult = 'sent' | 'gone' | 'retry' | 'failed';

export abstract class PushSender {
  abstract readonly enabled: boolean;
  abstract send(device: PushDevice, m: PushMessage): Promise<PushResult>;
}

/** Firebase Cloud Messaging, HTTP v1. Off until FIREBASE_SERVICE_ACCOUNT is set. */
@Injectable()
export class FcmSender extends PushSender {
  private access?: { token: string; until: number };
  constructor(@Inject(CONFIG) private readonly config: Config) { super(); }
  get enabled() { return !!this.config.FIREBASE_SERVICE_ACCOUNT; }

  private async accessToken() {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const a = this.config.FIREBASE_SERVICE_ACCOUNT!, url = 'https://oauth2.googleapis.com/token';
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
      .setProtectedHeader({ alg: 'RS256' }).setIssuer(a.client_email).setAudience(url).setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(a.private_key, 'RS256'));
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Google refused the Firebase service account (${r.status})`);
    const b = await r.json() as { access_token: string; expires_in: number };
    this.access = { token: b.access_token, until: Date.now() + (b.expires_in - 300) * 1000 };
    return b.access_token;
  }

  async send(d: PushDevice, m: PushMessage): Promise<PushResult> {
    try {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${this.config.FIREBASE_SERVICE_ACCOUNT!.project_id}/messages:send`, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${await this.accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: {
          [d.idType]: d.id,
          notification: { title: m.title, body: m.body },
          data: { ...Object.fromEntries(Object.entries(m.data).map(([k, v]) => [k, String(v)])), notificationId: String(m.id), kind: m.kind },
          // The tag makes a repeated delivery replace the first one instead of showing twice.
          android: { priority: 'high', ttl: '86400s', notification: { tag: `n${m.id}` } },
        } }),
      });
      if (r.ok) return 'sent';
      const e = (await r.json().catch(() => null) as { error?: { details?: { errorCode?: string }[] } } | null)?.error;
      const code = e?.details?.find((x) => x.errorCode)?.errorCode;
      if (code === 'UNREGISTERED') return 'gone';
      if (r.status === 429 || r.status >= 500) return 'retry';
      if (r.status === 401) this.access = undefined;
      console.error(`push refused: ${r.status} ${code ?? ''}`);
      return r.status === 401 ? 'retry' : 'failed';
    } catch (e) {
      console.error('push failed:', (e as Error).message);
      return 'retry';
    }
  }
}
