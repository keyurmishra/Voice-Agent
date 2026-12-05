import { createApp } from './createApp.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { logger } from './utils/logger.js';

const app = createApp();

// On Vercel the platform imports the default export; elsewhere (local, Render) we listen.
if (!process.env.VERCEL) {
  app.listen(env.port, () => logger.info(`Server listening on port ${env.port}`));
  connectDatabase().catch((err) => logger.error({ err }, 'initial database connection failed'));
}

export default app;
