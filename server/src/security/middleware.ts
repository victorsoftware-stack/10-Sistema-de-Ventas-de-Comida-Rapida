import type { Request, Response, NextFunction, RequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import type { AuthUser, UserRole } from '@sabor/shared';
import type { ServerConfig } from '../config.js';
import type { Db } from '../db/connection.js';
import { verifyAccessToken } from './crypto.js';
import { logAuditEvent } from './audit.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/**
 * OWASP A05: Strict security headers via Helmet.
 */
export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  });
}

/**
 * OWASP A05: Strict allowlist CORS (never reflects arbitrary Origin with credentials).
 */
export function createCorsMiddleware(config: ServerConfig): RequestHandler {
  const allowed = new Set(config.corsOrigins);
  return cors({
    origin(origin, callback) {
      if (!origin || allowed.has(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key'],
  });
}

/**
 * OWASP A07: Brute-force protection on authentication endpoints.
 */
export function createLoginRateLimiter(config: ServerConfig): RequestHandler {
  return rateLimit({
    windowMs: config.loginRateLimitWindowMs,
    max: config.loginRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many login attempts. Please try again later.',
      code: 'RATE_LIMITED',
    },
  });
}

export function createApiRateLimiter(): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Please slow down.',
      code: 'RATE_LIMITED',
    },
  });
}

/**
 * OWASP A01 / A07: Authenticates session cookie (HttpOnly) or Bearer token with strict HS256 verification.
 */
export function createAuthMiddleware(config: ServerConfig): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[config.cookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }

    const user = verifyAccessToken(token, config.jwtSecret);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session', code: 'INVALID_TOKEN' });
      return;
    }

    req.user = user;
    next();
  };
}

/**
 * OWASP A01: Role-Based Access Control guard with OWASP A09 audit logging on denial.
 */
export function requireRole(db: Db, ...roles: UserRole[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      logAuditEvent(db, {
        userId: req.user.id,
        username: req.user.username,
        action: 'ACCESS_DENIED',
        resource: `${req.method} ${req.originalUrl}`,
        ipAddress: getClientIp(req),
        details: { requiredRoles: roles, actualRole: req.user.role },
      });
      res.status(403).json({ error: 'Insufficient permissions', code: 'FORBIDDEN' });
      return;
    }
    next();
  };
}

/**
 * OWASP A05: Safe global error handler (never leaks stack traces or internal SQL messages).
 */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      issues: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }

  if (err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number') {
    const httpErr = err as { status: number; message?: string; code?: string };
    res.status(httpErr.status).json({
      error: httpErr.message || 'Request failed',
      code: httpErr.code || 'HTTP_ERROR',
    });
    return;
  }

  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}
