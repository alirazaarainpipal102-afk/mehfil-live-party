import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 characters');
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
  ADMIN_PANEL_URL: z.url().default('http://localhost:3000'),
  /** Number of reverse proxies in front of the server. Wrong values let clients fake their IP address. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
}).refine((c) => !(c.NODE_ENV === 'production' && c.SMS_PROVIDER === 'log'), { error: 'SMS_PROVIDER=log is not allowed in production' });

export type Config = z.output<typeof schema>;
export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error(`Invalid configuration:\n${r.error.issues.map((i) => `  ${i.path.join('.') || 'config'}: ${i.message}`).join('\n')}`);
  return r.data;
}
