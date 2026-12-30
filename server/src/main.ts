import { AdminAuthService } from './admin/admin-auth.js';
import { createApp } from './app.js';
import { loadConfig } from './common/config.js';
import { NotificationWorker } from './notifications/worker.js';

const config = loadConfig();
const app = await createApp(config);
if (config.BOOTSTRAP_ADMIN_EMAIL) {
  const link = await app.get(AdminAuthService).superAdminLink(config.BOOTSTRAP_ADMIN_EMAIL, 'Owner', false, true);
  if (link) console.log(`\nNo administrator exists yet. Open this link within one hour to choose a password (restart for a new one):\n${link}\n`);
}
await app.listen(config.PORT, config.HOST);
app.get(NotificationWorker).start();
