import { Router } from 'express';
import { loginSchema, type AuthUser, type UserRole } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { hashPassword, signAccessToken, verifyPassword } from '../security/crypto.js';
import { createAuthMiddleware, createLoginRateLimiter, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

interface UserRow {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  password_hash: string;
  active: number;
}

// Pre-computed dummy hash for constant-time rejection of non-existent usernames (OWASP A07)
const DUMMY_HASH = hashPassword('dummy-timing-shield-password-2026!');

export function createAuthRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const loginLimiter = createLoginRateLimiter(config);
  const authenticate = createAuthMiddleware(config);

  router.post('/login', loginLimiter, (req, res, next) => {
    try {
      const { username, password } = loginSchema.parse(req.body);
      const ip = getClientIp(req);

      const userRow = db
        .prepare(`SELECT id, username, name, role, password_hash, active FROM users WHERE username = ?`)
        .get(username.toLowerCase()) as unknown as UserRow | undefined;

      const validPassword = userRow
        ? verifyPassword(password, userRow.password_hash)
        : verifyPassword(password, DUMMY_HASH);

      if (!userRow || !userRow.active || !validPassword) {
        logAuditEvent(db, {
          userId: userRow?.id ?? null,
          username: username.toLowerCase(),
          action: 'LOGIN_FAILED',
          resource: 'POST /api/auth/login',
          ipAddress: ip,
          details: { reason: 'invalid_credentials' },
        });
        res.status(401).json({
          error: 'Invalid username or password',
          code: 'INVALID_CREDENTIALS',
        });
        return;
      }

      const authUser: AuthUser = {
        id: userRow.id,
        username: userRow.username,
        name: userRow.name,
        role: userRow.role,
      };

      const token = signAccessToken(authUser, config.jwtSecret);

      res.cookie(config.cookieName, token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: config.nodeEnv === 'production',
        maxAge: 12 * 60 * 60 * 1000,
        path: '/',
      });

      logAuditEvent(db, {
        userId: authUser.id,
        username: authUser.username,
        action: 'LOGIN_SUCCESS',
        resource: 'POST /api/auth/login',
        ipAddress: ip,
        details: { role: authUser.role },
      });

      res.json({ user: authUser });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (req, res) => {
    res.clearCookie(config.cookieName, {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.nodeEnv === 'production',
      path: '/',
    });
    res.json({ ok: true });
  });

  router.get('/me', authenticate, (req, res) => {
    res.json({ user: req.user });
  });

  return router;
}
