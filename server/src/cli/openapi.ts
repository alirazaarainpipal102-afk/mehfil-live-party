// Writes docs/openapi.json from the running code. Needs no database.
import { writeFile } from 'node:fs/promises';
import { createApp, openApi } from '../app.js';

const app = await createApp({
  NODE_ENV: 'test', PORT: 0, HOST: '127.0.0.1', DATABASE_URL: 'postgres://unused', REDIS_URL: 'redis://127.0.0.1:1', JWT_SECRET: 'x'.repeat(32), OTP_SECRET: 'x'.repeat(32),
  MFA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'), GOOGLE_CLIENT_IDS: '', SMS_PROVIDER: 'none', TEST_PHONES: new Map(), FIREBASE_SERVICE_ACCOUNT: null, GOOGLE_PLAY_SERVICE_ACCOUNT: null, GOOGLE_PLAY_PACKAGE: 'com.mehfilparty.app', GOOGLE_PLAY_TEST_PURCHASES: false, BOOTSTRAP_ADMIN_EMAIL: '', AGORA_APP_ID: '', AGORA_APP_CERTIFICATE: '', ADMIN_PANEL_URL: 'http://localhost:3000', TRUST_PROXY_HOPS: 0,
});
await writeFile(new URL('../../../../docs/openapi.json', import.meta.url), `${JSON.stringify(openApi(app), null, 1)}\n`);
process.exit(0);
