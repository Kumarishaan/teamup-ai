import { Router } from 'express';
import { sendSuccess } from '../utils/apiResponse.js';
import { databaseStatus } from '../config/db.js';
import { env } from '../config/env.js';

const router = Router();

router.get('/', (req, res) => {
  const database = databaseStatus();
  sendSuccess(res, {
    message: database === 'connected' ? 'Service healthy' : 'Service running, database unavailable',
    data: {
      status: database === 'connected' ? 'ok' : 'degraded',
      service: 'teamup-ai-api',
      version: env.appVersion,
      environment: env.nodeEnv,
      database,
      frontend: req.app.locals.frontend ?? 'disabled',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

export default router;
