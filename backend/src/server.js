import { env, validateEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';

async function start() {
  validateEnv();

  const app = createApp();

  try {
    await connectDatabase();
  } catch (err) {
    if (env.isProduction) throw err;
    // In development keep the API up so the frontend and /health can be used
    // while MongoDB is being configured. /health reports "degraded".
    console.warn(`[db] not connected: ${err.message}`);
  }

  const server = app.listen(env.port, () => {
    console.log(`[server] TeamUp AI API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDatabase().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('[server] failed to start:', err.message);
  process.exit(1);
});
