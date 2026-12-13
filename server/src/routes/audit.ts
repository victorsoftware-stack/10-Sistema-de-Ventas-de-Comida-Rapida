import { Router } from 'express';
import type { AuditLog } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, requireRole } from '../security/middleware.js';

interface AuditRow {
  id: string;
  user_id: string | null;
  username: string | null;
  action: string;
  resource: string;
  ip_address: string;
  details_json: string;
  created_at: string;
}

export function createAuditRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config);

  // OWASP A01 + A09: Strictly ADMIN-only security audit trail
  router.get('/', authenticate, requireRole(db, 'ADMIN'), (req, res) => {
    const limitRaw = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.floor(limitRaw)), 250) : 100;

    const rows = db
      .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`)
      .all(limit) as unknown as AuditRow[];

    const logs: AuditLog[] = rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      username: r.username,
      action: r.action,
      resource: r.resource,
      ip_address: r.ip_address,
      details: JSON.parse(r.details_json || '{}') as Record<string, unknown>,
      created_at: r.created_at,
    }));

    res.json({ logs });
  });

  return router;
}
