import { Router } from 'express';
import { changePasswordSchema, loginSchema, type AuthUser, type UserRole } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { hashPassword, signAccessToken, verifyAccessTokenDetailed, verifyPassword } from '../security/crypto.js';
import { createAuthMiddleware, createLoginRateLimiter, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

interface UserRow {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  password_hash: string;
  active: number;
  must_change_password: number;
}

const DUMMY_HASH = hashPassword('dummy-timing-shield-password-2026!');

export function createAuthRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const loginLimiter = createLoginRateLimiter(config);
  const authenticate = createAuthMiddleware(config, db);

  router.post('/login', loginLimiter, (req, res, next) => {
    try {
      const { username, password } = loginSchema.parse(req.body);
      const ip = getClientIp(req);

      const userRow = db
        .prepare(
          `SELECT id, username, name, role, password_hash, active, must_change_password
           FROM users WHERE username = ?`
        )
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
        must_change_password: Boolean(userRow.must_change_password),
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

  /**
   * OWASP A07: Server-side token revocation on logout so stolen/replayed JWTs are immediately invalid.
   */
  router.post('/logout', (req, res) => {
    const cookieToken = req.cookies?.[config.cookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const token = cookieToken || bearerToken;

    if (token) {
      const session = verifyAccessTokenDetailed(token, config.jwtSecret);
      if (session) {
        db.prepare(`INSERT OR IGNORE INTO revoked_tokens (jti, expires_at, revoked_at) VALUES (?, ?, ?)`).run(
          session.jti,
          session.expiresAt,
          new Date().toISOString()
        );
        logAuditEvent(db, {
          userId: session.user.id,
          username: session.user.username,
          action: 'LOGOUT',
          resource: 'POST /api/auth/logout',
          ipAddress: getClientIp(req),
          details: { jti_revoked: true },
        });
      }
    }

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

  router.post('/change-password', authenticate, (req, res, next) => {
    try {
      const { current_password, new_password } = changePasswordSchema.parse(req.body);
      const userRow = db
        .prepare(`SELECT id, username, name, role, password_hash FROM users WHERE id = ?`)
        .get(req.user!.id) as unknown as UserRow | undefined;

      if (!userRow || !verifyPassword(current_password, userRow.password_hash)) {
        res.status(400).json({ error: 'Current password is incorrect', code: 'INVALID_CURRENT_PASSWORD' });
        return;
      }

      const nextHash = hashPassword(new_password);
      db.prepare(`UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?`).run(
        nextHash,
        userRow.id
      );

      logAuditEvent(db, {
        userId: userRow.id,
        username: userRow.username,
        action: 'PASSWORD_CHANGED',
        resource: 'POST /api/auth/change-password',
        ipAddress: getClientIp(req),
        details: { rotated: true },
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
