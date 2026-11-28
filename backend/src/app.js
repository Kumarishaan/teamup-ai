import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { NOTIFICATION_TYPE, SCAN_STATUS } from './models/index.js';
import { setAnalysisNotifier } from './modules/github/github.analysis.js';
import { notify } from './modules/notifications/notifications.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Wire GitHub scan completion → in-app/push notification (avoids a circular import).
setAnalysisNotifier((userId, status) =>
  notify({
    recipient: userId,
    type: NOTIFICATION_TYPE.GITHUB_SCAN_FINISHED,
    title: status === SCAN_STATUS.FAILED ? 'GitHub analysis failed' : 'GitHub analysis ready',
    message:
      status === SCAN_STATUS.FAILED
        ? 'We could not analyze your repositories. You can retry from your GitHub analytics page.'
        : `Your repository analysis finished${status === SCAN_STATUS.PARTIAL ? ' (partially)' : ''}.`,
    entityType: 'GitHubAnalytics',
    link: '/app/github',
  }),
);

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // correct client IPs behind Cloud Run / Render proxies

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://avatars.githubusercontent.com', 'https:'],
          connectSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          frameAncestors: ["'none'"],
          // Only force https in production (local single-service testing runs over http).
          upgradeInsecureRequests: env.isProduction ? [] : null,
        },
      },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (curl, server-to-server, native HTTP) with no Origin header.
        if (!origin || env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error(`CORS: origin ${origin} is not allowed`));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/v1', apiRoutes);
  app.use('/api', notFoundHandler);

  // Optional single-service deployment: serve the built React app with SPA fallback.
  const distDir = path.resolve(__dirname, '../../frontend/dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  // Reported by /health so a missing or disabled web build is visible remotely.
  app.locals.frontend = !env.serveFrontend ? 'disabled' : hasDist ? 'served' : 'missing';
  if (env.serveFrontend && hasDist) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
  } else if (env.serveFrontend && !env.isTest) {
    console.warn(`[server] SERVE_FRONTEND=true but ${distDir} does not exist — only the API is served. Build with the root Dockerfile.`);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
