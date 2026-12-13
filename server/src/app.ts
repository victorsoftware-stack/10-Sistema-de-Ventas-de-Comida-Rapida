import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import { loadConfig, type ServerConfig } from './config.js';
import { openDatabase, type Db } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import {
  createApiRateLimiter,
  createCorsMiddleware,
  createHelmetMiddleware,
  errorHandler,
} from './security/middleware.js';
import { createAuthRouter } from './routes/auth.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createOrdersRouter } from './routes/orders.js';
import { createShiftsAndReportsRouter } from './routes/shifts.js';
import { createSyncRouter } from './routes/sync.js';
import { createAuditRouter } from './routes/audit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AppInstance {
  app: Express;
  db: Db;
  config: ServerConfig;
}

export function createApp(overrides: Partial<ServerConfig> = {}): AppInstance {
  const config = loadConfig(overrides);
  const db = openDatabase(config.databasePath);
  seedDatabase(db);

  const app = express();

  // OWASP A05: Hide server fingerprinting
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware(config));
  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));

  if (config.nodeEnv !== 'test') {
    app.use('/api', createApiRateLimiter());
  }

  // API Routes
  app.use('/api', createSyncRouter(db, config));
  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api', createCatalogRouter(db, config));
  app.use('/api/orders', createOrdersRouter(db, config));
  app.use('/api', createShiftsAndReportsRouter(db, config));
  app.use('/api/audit-logs', createAuditRouter(db, config));

  // Unknown API routes -> JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  // In production or built mode, serve compiled SPA static files
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);

  return { app, db, config };
}
