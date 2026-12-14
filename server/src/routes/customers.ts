import crypto from 'node:crypto';
import { Router } from 'express';
import { customerUpsertSchema, type Customer } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

export function createCustomersRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.get('/customers', authenticate, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rows = q
      ? (db
          .prepare(
            `SELECT * FROM customers
             WHERE name LIKE ? OR phone LIKE ? OR neighborhood LIKE ? OR address LIKE ?
             ORDER BY orders_count DESC, updated_at DESC
             LIMIT 100`
          )
          .all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`) as unknown as Customer[])
      : (db
          .prepare(`SELECT * FROM customers ORDER BY orders_count DESC, updated_at DESC LIMIT 100`)
          .all() as unknown as Customer[]);

    res.json({ customers: rows });
  });

  router.post('/customers', authenticate, (req, res, next) => {
    try {
      const data = customerUpsertSchema.parse(req.body);
      const now = new Date().toISOString();
      const existing = db.prepare(`SELECT * FROM customers WHERE phone = ?`).get(data.phone) as unknown as
        | Customer
        | undefined;

      if (existing) {
        db.prepare(`
          UPDATE customers SET name = ?, address = ?, neighborhood = ?, delivery_fee_cop = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(data.name, data.address, data.neighborhood, data.delivery_fee_cop, data.notes, now, existing.id);

        const updated = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(existing.id) as unknown as Customer;
        res.json({ customer: updated });
        return;
      }

      const id = crypto.randomUUID();
      db.prepare(`
        INSERT INTO customers (id, name, phone, address, neighborhood, delivery_fee_cop, orders_count, total_spent_cop, notes, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
      `).run(id, data.name, data.phone, data.address, data.neighborhood, data.delivery_fee_cop, data.notes, now);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'CUSTOMER_CREATED',
        resource: `customers/${id}`,
        ipAddress: getClientIp(req),
        details: { neighborhood: data.neighborhood },
      });

      const created = db.prepare(`SELECT * FROM customers WHERE id = ?`).get(id) as unknown as Customer;
      res.status(201).json({ customer: created });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
