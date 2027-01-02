import { SignJWT, importPKCS8 } from 'jose';
import { z } from 'zod';

export interface ServiceAccount { project_id: string; client_email: string; private_key: string }

/** The JSON key of a Google service account, as is or in base64. Empty: null. */
export const serviceAccount = (name: string) => z.string().default('').transform((v, ctx) => {
  if (!v) return null;
  try {
    const a = JSON.parse(v.trim().startsWith('{') ? v : Buffer.from(v, 'base64').toString('utf8'));
    if (['project_id', 'client_email', 'private_key'].every((k) => typeof a[k] === 'string')) return a as ServiceAccount;
  } catch { /* reported below, without the content */ }
  ctx.addIssue(`must be the JSON key of a ${name} service account`);
  return z.NEVER;
});

/** Signs in to a Google API as a service account and keeps the access token until shortly before it ends. */
export class GoogleAccess {
  private access?: { token: string; until: number };
  constructor(private readonly account: ServiceAccount, private readonly scope: string) {}
  forget() { this.access = undefined; }
  async token() {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const url = 'https://oauth2.googleapis.com/token';
    const assertion = await new SignJWT({ scope: this.scope })
      .setProtectedHeader({ alg: 'RS256' }).setIssuer(this.account.client_email).setAudience(url).setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(this.account.private_key, 'RS256'));
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`Google refused the service account (${r.status})`);
    const b = await r.json() as { access_token: string; expires_in: number };
    this.access = { token: b.access_token, until: Date.now() + (b.expires_in - 300) * 1000 };
    return b.access_token;
  }
}
