import { createApp } from './app.js';
import { loadConfig } from './common/config.js';

const config = loadConfig();
const app = await createApp(config);
await app.listen(config.PORT, config.HOST);
