import crypto from 'node:crypto';
import { Router } from 'express';
import {
  createOrderSchema,
  openShiftSchema,
  syncPushSchema,
  updateOrderStatusSchema,
  type Category,
  type SyncPullResponse,
  type SyncPushResult,
} from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';
import { createOrderCanonical, findOrderById, hydrateOrders } from '../services/orderService.js';
import { mapProductRow } from './catalog.js';

export function createSyncRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config);

  /**
   * Public lightweight heartbeat used by the Offline-First Sync Engine to verify real API reachability.
   */
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sabor-de-barrio-pos',
      server_time: new Date().toISOString(),
    });
  });

  /**
   * Offline -> Online Push: Idempotently applies queued mutations created while offline.
   */
  router.post('/sync/push', authenticate, (req, res, next) => {
    try {
      const { operations } = syncPushSchema.parse(req.body);
      const ip = getClientIp(req);
      const results: SyncPushResult[] = [];

      for (const op of operations) {
        try {
          if (op.entity === 'ORDER') {
            const parsedOrder = createOrderSchema.parse({
              ...op.payload,
              sync_origin: 'OFFLINE',
            });
            const { order, duplicate } = createOrderCanonical(db, req.user!, parsedOrder, ip);
            results.push({
              op_id: op.op_id,
              status: duplicate ? 'DUPLICATE' : 'APPLIED',
              server_order: order,
            });
          } else if (op.entity === 'ORDER_STATUS') {
            const orderId = typeof op.payload.order_id === 'string' ? op.payload.order_id : '';
            const { status } = updateOrderStatusSchema.parse({ status: op.payload.status });
            const existing = findOrderById(db, orderId);
            if (!existing) {
              results.push({ op_id: op.op_id, status: 'REJECTED', error: 'Order not found' });
              continue;
            }
            if (status === 'CANCELLED' && req.user!.role !== 'ADMIN' && existing.user_id !== req.user!.id) {
              results.push({ op_id: op.op_id, status: 'REJECTED', error: 'Forbidden' });
              continue;
            }
            db.prepare(`UPDATE orders SET status = ?, updated_at = ? WHERE id = ?`).run(
              status,
              new Date().toISOString(),
              orderId
            );
            results.push({
              op_id: op.op_id,
              status: 'APPLIED',
              server_order: findOrderById(db, orderId) ?? undefined,
            });
          } else if (op.entity === 'CASH_SHIFT') {
            const parsedShift = openShiftSchema.parse(op.payload);
            const existingShift = parsedShift.id
              ? db.prepare(`SELECT id FROM cash_shifts WHERE id = ?`).get(parsedShift.id)
              : undefined;
            if (existingShift) {
              results.push({ op_id: op.op_id, status: 'DUPLICATE' });
              continue;
            }
            const openShift = db.prepare(`SELECT id FROM cash_shifts WHERE status = 'OPEN' LIMIT 1`).get();
            if (openShift) {
              results.push({ op_id: op.op_id, status: 'DUPLICATE' });
              continue;
            }
            db.prepare(`
              INSERT INTO cash_shifts (id, user_id, opening_cash_cop, closing_cash_cop, status, opened_at, closed_at)
              VALUES (?, ?, ?, NULL, 'OPEN', ?, NULL)
            `).run(
              parsedShift.id ?? crypto.randomUUID(),
              req.user!.id,
              parsedShift.opening_cash_cop,
              op.created_at
            );
            results.push({ op_id: op.op_id, status: 'APPLIED' });
          }
        } catch (opErr) {
          const msg = opErr instanceof Error ? opErr.message : 'Operation rejected';
          results.push({
            op_id: op.op_id,
            status: 'REJECTED',
            error: msg,
          });
        }
      }

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'SYNC_PUSH',
        resource: 'POST /api/sync/push',
        ipAddress: ip,
        details: {
          total: operations.length,
          applied: results.filter((r) => r.status === 'APPLIED').length,
          duplicates: results.filter((r) => r.status === 'DUPLICATE').length,
          rejected: results.filter((r) => r.status === 'REJECTED').length,
        },
      });

      res.json({
        server_time: new Date().toISOString(),
        results,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * Online -> Offline Delta Pull: Downloads updated catalog, recent orders, and current cash shift.
   */
  router.get('/sync/pull', authenticate, (req, res, next) => {
    try {
      const since = typeof req.query.since === 'string' && req.query.since.length >= 10 ? req.query.since : null;

      const categories = db
        .prepare(`SELECT * FROM categories ORDER BY sort_order ASC`)
        .all() as unknown as Category[];

      const productRows = since
        ? db.prepare(`SELECT * FROM products WHERE updated_at >= ? ORDER BY category_id, name_es ASC`).all(since)
        : db.prepare(`SELECT * FROM products ORDER BY category_id, name_es ASC`).all();

      const orderRows = since
        ? db
            .prepare(
              `SELECT o.*, u.name AS cashier_name
               FROM orders o
               LEFT JOIN users u ON u.id = o.user_id
               WHERE o.updated_at >= ?
               ORDER BY o.created_at DESC
               LIMIT 150`
            )
            .all(since)
        : db
            .prepare(
              `SELECT o.*, u.name AS cashier_name
               FROM orders o
               LEFT JOIN users u ON u.id = o.user_id
               ORDER BY o.created_at DESC
               LIMIT 150`
            )
            .all();

      const activeShiftRow = db
        .prepare(
          `SELECT s.*, u.name AS user_name
           FROM cash_shifts s
           LEFT JOIN users u ON u.id = s.user_id
           WHERE s.status = 'OPEN'
           ORDER BY s.opened_at DESC
           LIMIT 1`
        )
        .get() as
        | {
            id: string;
            user_id: string;
            user_name: string | null;
            opening_cash_cop: number;
            closing_cash_cop: number | null;
            status: 'OPEN' | 'CLOSED';
            opened_at: string;
            closed_at: string | null;
          }
        | undefined;

      const response: SyncPullResponse = {
        server_time: new Date().toISOString(),
        categories,
        products: (productRows as never[]).map(mapProductRow),
        orders: hydrateOrders(db, orderRows as never[]),
        active_shift: activeShiftRow
          ? {
              id: activeShiftRow.id,
              user_id: activeShiftRow.user_id,
              user_name: activeShiftRow.user_name ?? undefined,
              opening_cash_cop: activeShiftRow.opening_cash_cop,
              closing_cash_cop: activeShiftRow.closing_cash_cop,
              status: activeShiftRow.status,
              opened_at: activeShiftRow.opened_at,
              closed_at: activeShiftRow.closed_at,
            }
          : null,
      };

      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
