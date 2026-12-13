import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface ServerConfig {
  nodeEnv: string;
  port: number;
  corsOrigins: string[];
  jwtSecret: string;
  databasePath: string;
  cookieName: string;
  loginRateLimitMax: number;
  loginRateLimitWindowMs: number;
}

const DEFAULT_DEV_SECRET = 'dev-only-sabor-de-barrio-secret-key-change-in-production-64chars!!';

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const jwtSecret = overrides.jwtSecret ?? process.env.JWT_SECRET ?? DEFAULT_DEV_SECRET;

  if (nodeEnv === 'production' && (jwtSecret === DEFAULT_DEV_SECRET || jwtSecret.length < 32)) {
    throw new Error('OWASP A02 Violation: JWT_SECRET must be set to a strong 32+ char secret in production.');
  }

  const rawCors = process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4000';
  const corsOrigins =
    overrides.corsOrigins ??
    rawCors
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return {
    nodeEnv,
    port: overrides.port ?? Number(process.env.PORT ?? 4000),
    corsOrigins,
    jwtSecret,
    databasePath:
      overrides.databasePath ??
      process.env.DATABASE_PATH ??
      path.resolve(__dirname, '../data/sabor_barrio.sqlite'),
    cookieName: overrides.cookieName ?? 'sabor_pos_token',
    loginRateLimitMax: overrides.loginRateLimitMax ?? 5,
    loginRateLimitWindowMs: overrides.loginRateLimitWindowMs ?? 15 * 60 * 1000,
  };
}
