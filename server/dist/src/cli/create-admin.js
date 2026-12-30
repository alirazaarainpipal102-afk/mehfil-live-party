// Creates the first Super Admin, or a recovery link for an existing one. Needs access to the server itself.
// Usage: npm run admin:create -- owner@example.com "Full Name" [--reset-mfa]
import { AdminAuthService } from '../admin/admin-auth.js';
import { createApp } from '../app.js';
import { loadConfig } from '../common/config.js';
import { Db } from '../common/db.js';
const [email, name, flag] = process.argv.slice(2);
if (!email?.includes('@') || !name) {
    console.error('Usage: npm run admin:create -- owner@example.com "Full Name" [--reset-mfa]');
    process.exit(1);
}
const app = await createApp({ ...loadConfig(), NODE_ENV: 'test' });
await app.init();
const link = await app.get(Db).tx(async (tx) => {
    const a = (await tx.one(`INSERT INTO admin_accounts (email, name) VALUES ($1, $2) ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id, status`, [email, name]));
    if (a.status === 'suspended')
        throw new Error('This account is suspended.');
    await tx.query(`INSERT INTO admin_account_roles (admin_id, role_key) VALUES ($1, 'super_admin') ON CONFLICT DO NOTHING`, [a.id]);
    await tx.query(`INSERT INTO audit_logs (action, target_type, target_id, reason, detail) VALUES ('admin.cli_link', 'admin', $1, 'created on the server command line', $2)`, [a.id, { email, resetMfa: flag === '--reset-mfa' }]);
    return app.get(AdminAuthService).setupLink(tx, a.id, { resetMfa: flag === '--reset-mfa' });
});
console.log(`Open this link within one hour to choose a password:\n${link}`);
await app.close();
