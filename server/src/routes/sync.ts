import crypto from 'node:crypto';
import { Router } from 'express';
import {
  cashExpenseCreateSchema,
  closeShiftSchema,
  createOrderSchema,
  openShiftSchema,
  syncPushSchema,
  updateOrderStatusSchema,
  type BusinessSettings,
  type CashExpense,
  type Category,
  type Customer,
  type Ingredient,
  type SyncPullResponse,
  type SyncPushResult,
} from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';
import {
  adjustIngredientsForOrderItems,
  createOrderCanonical,
  findOrderById,
  hydrateOrders,
} from '../services/orderService.js';
import { mapProductRow } from './catalog.js';
import { computeStockStatusByProduct } from './inventory.js';

export function createSyncRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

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
            if (status === 'CANCELLED' && existing.status !== 'CANCELLED') {
              adjustIngredientsForOrderItems(db, existing.items, 'RESTORE');
            }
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
          } else if (op.entity === 'CLOSE_SHIFT') {
            const shiftId = typeof op.payload.shift_id === 'string' ? op.payload.shift_id : '';
            const { closing_cash_cop } = closeShiftSchema.parse({
              closing_cash_cop: op.payload.closing_cash_cop,
            });
            const shift = db
              .prepare(`SELECT id, user_id, status FROM cash_shifts WHERE id = ?`)
              .get(shiftId) as { id: string; user_id: string; status: string } | undefined;
            if (!shift) {
              results.push({ op_id: op.op_id, status: 'REJECTED', error: 'Shift not found' });
              continue;
            }
            if (shift.status === 'CLOSED') {
              results.push({ op_id: op.op_id, status: 'DUPLICATE' });
              continue;
            }
            if (req.user!.role !== 'ADMIN' && shift.user_id !== req.user!.id) {
              results.push({ op_id: op.op_id, status: 'REJECTED', error: 'Forbidden' });
              continue;
            }
            db.prepare(`UPDATE cash_shifts SET closing_cash_cop = ?, status = 'CLOSED', closed_at = ? WHERE id = ?`).run(
              closing_cash_cop,
              op.created_at,
              shiftId
            );
            results.push({ op_id: op.op_id, status: 'APPLIED' });
          } else if (op.entity === 'CASH_EXPENSE') {
            const parsedExp = cashExpenseCreateSchema.parse(op.payload);
            const expId = parsedExp.id ?? crypto.randomUUID();
            const existingExp = db.prepare(`SELECT id FROM cash_expenses WHERE id = ?`).get(expId);
            if (existingExp) {
              results.push({ op_id: op.op_id, status: 'DUPLICATE' });
              continue;
            }
            db.prepare(`
              INSERT INTO cash_expenses (id, shift_id, user_id, category, description, amount_cop, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `).run(
              expId,
              parsedExp.shift_id ?? null,
              req.user!.id,
              parsedExp.category,
              parsedExp.description,
              parsedExp.amount_cop,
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

      const expenses = db
        .prepare(
          `SELECT e.*, u.name AS user_name FROM cash_expenses e LEFT JOIN users u ON u.id = e.user_id ORDER BY e.created_at DESC LIMIT 80`
        )
        .all() as unknown as CashExpense[];

      const ingredients = db
        .prepare(`SELECT * FROM ingredients ORDER BY (stock_qty <= min_stock_qty) DESC, name_es ASC`)
        .all() as unknown as Ingredient[];

      const customers = db
        .prepare(`SELECT * FROM customers ORDER BY orders_count DESC, updated_at DESC LIMIT 100`)
        .all() as unknown as Customer[];

      const settings = db
        .prepare(`SELECT * FROM business_settings WHERE id = 1`)
        .get() as unknown as BusinessSettings;

      const stockMap = computeStockStatusByProduct(db);

      const response: SyncPullResponse = {
        server_time: new Date().toISOString(),
        categories,
        products: (productRows as never[]).map((row) => {
          const mapped = mapProductRow(row);
          return {
            ...mapped,
            stock_status: stockMap.get(mapped.id) ?? 'OK',
            available: mapped.available && stockMap.get(mapped.id) !== 'OUT',
          };
        }),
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
        expenses,
        ingredients,
        customers,
        settings,
      };

      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
