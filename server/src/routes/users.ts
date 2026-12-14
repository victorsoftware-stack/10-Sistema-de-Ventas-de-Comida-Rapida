import crypto from 'node:crypto';
import { Router } from 'express';
import { createUserSchema, updateUserSchema, type ManagedUser, type UserRole } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { hashPassword } from '../security/crypto.js';
import { createAuthMiddleware, getClientIp, requireRole } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

interface UserRow {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  active: number;
  must_change_password: number;
  created_at: string;
}

function mapUser(r: UserRow): ManagedUser {
  return {
    id: r.id,
    username: r.username,
    name: r.name,
    role: r.role,
    active: Boolean(r.active),
    must_change_password: Boolean(r.must_change_password),
    created_at: r.created_at,
  };
}

export function createUsersRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.use(authenticate, requireRole(db, 'ADMIN'));

  router.get('/', (_req, res) => {
    const rows = db
      .prepare(`SELECT id, username, name, role, active, must_change_password, created_at FROM users ORDER BY created_at ASC`)
      .all() as unknown as UserRow[];
    res.json({ users: rows.map(mapUser) });
  });

  router.post('/', (req, res, next) => {
    try {
      const data = createUserSchema.parse(req.body);
      const uname = data.username.toLowerCase();
      const exists = db.prepare(`SELECT id FROM users WHERE username = ?`).get(uname);
      if (exists) {
        res.status(409).json({ error: 'Username already exists', code: 'USERNAME_TAKEN' });
        return;
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO users (id, username, name, role, password_hash, active, must_change_password, created_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, uname, data.name, data.role, hashPassword(data.password), data.must_change_password ? 1 : 0, now);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'USER_CREATED',
        resource: `users/${id}`,
        ipAddress: getClientIp(req),
        details: { created_username: uname, role: data.role },
      });

      const created = db
        .prepare(`SELECT id, username, name, role, active, must_change_password, created_at FROM users WHERE id = ?`)
        .get(id) as unknown as UserRow;
      res.status(201).json({ user: mapUser(created) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      const existing = db
        .prepare(`SELECT id, username, name, role, active, must_change_password, created_at FROM users WHERE id = ?`)
        .get(targetId) as unknown as UserRow | undefined;

      if (!existing) {
        res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
        return;
      }

      const updates = updateUserSchema.parse(req.body);

      // Guard against self-lockout / removing last active admin
      if (targetId === req.user!.id && (updates.active === false || updates.role === 'CASHIER')) {
        res.status(400).json({ error: 'You cannot disable or demote your own admin account', code: 'SELF_LOCKOUT_BLOCKED' });
        return;
      }

      const nextName = updates.name ?? existing.name;
      const nextRole = updates.role ?? existing.role;
      const nextActive = updates.active !== undefined ? (updates.active ? 1 : 0) : existing.active;
      const nextMustChange =
        updates.must_change_password !== undefined
          ? updates.must_change_password
            ? 1
            : 0
          : existing.must_change_password;

      if (updates.password) {
        db.prepare(`
          UPDATE users SET name = ?, role = ?, active = ?, must_change_password = ?, password_hash = ? WHERE id = ?
        `).run(nextName, nextRole, nextActive, nextMustChange, hashPassword(updates.password), targetId);
      } else {
        db.prepare(`
          UPDATE users SET name = ?, role = ?, active = ?, must_change_password = ? WHERE id = ?
        `).run(nextName, nextRole, nextActive, nextMustChange, targetId);
      }

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'USER_UPDATED',
        resource: `users/${targetId}`,
        ipAddress: getClientIp(req),
        details: {
          target_username: existing.username,
          role: nextRole,
          active: Boolean(nextActive),
          password_reset: Boolean(updates.password),
        },
      });

      const updated = db
        .prepare(`SELECT id, username, name, role, active, must_change_password, created_at FROM users WHERE id = ?`)
        .get(targetId) as unknown as UserRow;
      res.json({ user: mapUser(updated) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
