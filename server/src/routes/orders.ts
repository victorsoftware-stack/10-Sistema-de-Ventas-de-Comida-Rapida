import { Router } from 'express';
import { createOrderSchema, updateOrderStatusSchema, type OrderStatus } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';
import { createOrderCanonical, findOrderById, hydrateOrders } from '../services/orderService.js';

export function createOrdersRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config);

  router.use(authenticate);

  router.get('/', (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const limitRaw = Number(req.query.limit ?? 100);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.floor(limitRaw)), 250) : 100;

      const allowedStatuses = new Set<OrderStatus>(['PREPARING', 'READY', 'COMPLETED', 'CANCELLED']);
      const rows =
        status && allowedStatuses.has(status as OrderStatus)
          ? db
              .prepare(
                `SELECT o.*, u.name AS cashier_name
                 FROM orders o
                 LEFT JOIN users u ON u.id = o.user_id
                 WHERE o.status = ?
                 ORDER BY o.created_at DESC
                 LIMIT ?`
              )
              .all(status, limit)
          : db
              .prepare(
                `SELECT o.*, u.name AS cashier_name
                 FROM orders o
                 LEFT JOIN users u ON u.id = o.user_id
                 ORDER BY o.created_at DESC
                 LIMIT ?`
              )
              .all(limit);

      res.json({ orders: hydrateOrders(db, rows as never[]) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createOrderSchema.parse(req.body);
      const { order, duplicate } = createOrderCanonical(db, req.user!, parsed, getClientIp(req));
      res.status(duplicate ? 200 : 201).json({ order, duplicate });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/status', (req, res, next) => {
    try {
      const orderId = String(req.params.id);
      const { status } = updateOrderStatusSchema.parse(req.body);
      const existing = findOrderById(db, orderId);

      if (!existing) {
        res.status(404).json({ error: 'Order not found', code: 'NOT_FOUND' });
        return;
      }

      // OWASP A01: Only ADMIN can cancel someone else's order or cancel an already COMPLETED order
      if (status === 'CANCELLED') {
        const isOwner = existing.user_id === req.user!.id;
        if (req.user!.role !== 'ADMIN' && (!isOwner || existing.status === 'COMPLETED')) {
          logAuditEvent(db, {
            userId: req.user!.id,
            username: req.user!.username,
            action: 'ACCESS_DENIED',
            resource: `PATCH /api/orders/${orderId}/status`,
            ipAddress: getClientIp(req),
            details: { attempted_status: status, current_status: existing.status },
          });
          res.status(403).json({
            error: 'Only administrators can cancel completed or other cashiers orders',
            code: 'FORBIDDEN',
          });
          return;
        }
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`).run(status, now, orderId);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: status === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_STATUS_UPDATED',
        resource: `orders/${orderId}`,
        ipAddress: getClientIp(req),
        details: { from: existing.status, to: status, order_number: existing.order_number },
      });

      const updated = findOrderById(db, orderId);
      res.json({ order: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
