import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../common/config.js';
import { GoogleAccess } from '../common/google.js';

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
  private readonly access?: GoogleAccess;
  constructor(@Inject(CONFIG) private readonly config: Config) {
    super();
    if (config.FIREBASE_SERVICE_ACCOUNT) this.access = new GoogleAccess(config.FIREBASE_SERVICE_ACCOUNT, 'https://www.googleapis.com/auth/firebase.messaging');
  }
  get enabled() { return !!this.access; }

  async send(d: PushDevice, m: PushMessage): Promise<PushResult> {
    try {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${this.config.FIREBASE_SERVICE_ACCOUNT!.project_id}/messages:send`, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${await this.access!.token()}`, 'content-type': 'application/json' },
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
      if (r.status === 401) this.access!.forget();
      console.error(`push refused: ${r.status} ${code ?? ''}`);
      return r.status === 401 ? 'retry' : 'failed';
    } catch (e) {
      console.error('push failed:', (e as Error).message);
      return 'retry';
    }
  }
}
