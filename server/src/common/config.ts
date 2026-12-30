import { z } from 'zod';
import { serviceAccount } from './google.js';

const secret = z.string().min(32, 'must be at least 32 characters');
const hex32 = z.string().regex(/^[0-9a-f]{32}$/i, 'must be the 32 letters and digits shown in the Agora console');
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1),
  /** Owner connection used only for migrations. The running server should use a role without ownership. */
  MIGRATE_DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().min(1),
  JWT_SECRET: secret,
  OTP_SECRET: secret,
  /** Base64 of 32 random bytes; encrypts administrators' authenticator secrets. */
  MFA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be base64 of 32 bytes'),
  /** Comma-separated Google OAuth client IDs. Empty: Google sign-in is off. */
  GOOGLE_CLIENT_IDS: z.string().default(''),
  /** "log" prints codes to the server log and is refused in production. */
  SMS_PROVIDER: z.enum(['none', 'log']).default('none'),
  /**
   * Phone numbers with a fixed code, as "+923001112233=482913,...". No SMS is sent to them.
   * For trying the app before an SMS provider exists, and for store reviewers. Use numbers you own.
   */
  TEST_PHONES: z.string().default('').transform((v, ctx) => {
    const m = new Map<string, string>();
    for (const part of v.split(',').map((s) => s.trim()).filter(Boolean)) {
      const r = /^(\+[1-9]\d{8,14})=(\d{6})$/.exec(part);
      if (r) m.set(r[1], r[2]); else ctx.addIssue('must look like +923001112233=482913');
    }
    return m;
  }),
  /** The JSON key of a Firebase service account, as is or in base64. Empty: messages appear in the app but are not pushed. */
  FIREBASE_SERVICE_ACCOUNT: serviceAccount('Firebase'),
  /** The JSON key of a service account that Play Console allows to see orders. Empty: coins cannot be bought through Google Play. */
  GOOGLE_PLAY_SERVICE_ACCOUNT: serviceAccount('Google Play'),
  GOOGLE_PLAY_PACKAGE: z.string().regex(/^[A-Za-z0-9_.]+$/).default('com.mehfilparty.app'),
  /** Lets Play Console's licence testers get coins without paying. Only for a test server: coins can end as money. */
  GOOGLE_PLAY_TEST_PURCHASES: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  /** While no administrator exists, starting the server prints a one-time setup link for this address. */
  BOOTSTRAP_ADMIN_EMAIL: z.union([z.literal(''), z.email()]).default(''),
  /** Voice, from an Agora project with its App Certificate switched on. Empty: rooms work without sound. */
  AGORA_APP_ID: z.union([z.literal(''), hex32]).default(''),
  AGORA_APP_CERTIFICATE: z.union([z.literal(''), hex32]).default(''),
  ADMIN_PANEL_URL: z.url().default('http://localhost:3000'),
  /** See .env.example: a wrong value lets clients fake their IP address. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
}).refine((c) => !(c.NODE_ENV === 'production' && c.SMS_PROVIDER === 'log'), { error: 'SMS_PROVIDER=log is not allowed in production' });

export type Config = z.output<typeof schema>;
export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(`Invalid configuration:\n${r.error.issues.map((i) => `  ${i.path.join('.') || 'config'}: ${i.message}`).join('\n')}`);
  return r.data;
}
