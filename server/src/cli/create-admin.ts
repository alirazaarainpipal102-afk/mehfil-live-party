// Creates the first Super Admin, or a recovery link for an existing one. Needs access to the server itself.
// Usage: npm run admin:create -- owner@example.com "Full Name" [--reset-mfa]
import { AdminAuthService } from '../admin/admin-auth.js';
import { createApp } from '../app.js';
import { loadConfig } from '../common/config.js';

const [email, name, flag] = process.argv.slice(2);
if (!email?.includes('@') || !name) { console.error('Usage: npm run admin:create -- owner@example.com "Full Name" [--reset-mfa]'); process.exit(1); }
const app = await createApp({ ...loadConfig(), NODE_ENV: 'test' });
await app.init();
const link = await app.get(AdminAuthService).superAdminLink(email, name, flag === '--reset-mfa');
console.log(`Open this link within one hour to choose a password:\n${link}`);
await app.close();
