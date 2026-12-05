import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { clinic } from './config/clinic.js';
import { databaseStatus } from './config/database.js';
import { logger } from './utils/logger.js';
import { appointmentRoutes } from './routes/appointment.routes.js';
import { patientRoutes } from './routes/patient.routes.js';
import { webhookRoutes } from './routes/webhook.routes.js';
import { requireApiKey } from './middleware/auth.middleware.js';
import { apiLimiter } from './middleware/rateLimit.middleware.js';
import { ensureDb } from './middleware/db.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      // Browsers are blocked unless their origin is listed. Vapi calls server-to-server, so it needs no CORS.
      origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
      methods: ['GET', 'POST', 'PATCH'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  if (!env.isTest) {
    app.use(
      pinoHttp({
        logger,
        // Request and response bodies are never logged.
        serializers: {
          req: (req: { method: string; url: string }) => ({ method: req.method, url: req.url }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }

  app.get('/', (_req, res) => {
    res.json({ name: `${clinic.name} voice receptionist API`, health: '/api/health' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ success: true, status: 'ok', database: databaseStatus(), timezone: clinic.timezone, time: new Date().toISOString() });
  });

  app.use('/api/vapi', webhookRoutes);
  app.use('/api/appointments', apiLimiter, requireApiKey, ensureDb, appointmentRoutes);
  app.use('/api/patients', apiLimiter, requireApiKey, ensureDb, patientRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
