import crypto from 'node:crypto';
import { Router } from 'express';
import {
  cashExpenseCreateSchema,
  closeShiftSchema,
  openShiftSchema,
  type CashExpense,
  type CashShift,
  type DailyReport,
} from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

interface ShiftRow {
  id: string;
  user_id: string;
  user_name: string | null;
  opening_cash_cop: number;
  closing_cash_cop: number | null;
  status: 'OPEN' | 'CLOSED';
  opened_at: string;
  closed_at: string | null;
}

function hydrateShift(db: Db, row: ShiftRow): CashShift {
  const cashSales = db
    .prepare(
      `SELECT COALESCE(SUM(total_cop), 0) AS cash_total
       FROM orders
       WHERE shift_id = ? AND payment_method = 'CASH' AND status != 'CANCELLED'`
    )
    .get(row.id) as { cash_total: number };

  const expenseSum = db
    .prepare(
      `SELECT COALESCE(SUM(amount_cop), 0) AS exp_total
       FROM cash_expenses
       WHERE shift_id = ?`
    )
    .get(row.id) as { exp_total: number };

  const expensesTotal = Number(expenseSum.exp_total || 0);
  const expectedCash = Math.max(0, row.opening_cash_cop + Number(cashSales.cash_total || 0) - expensesTotal);
  const discrepancy = row.closing_cash_cop !== null ? row.closing_cash_cop - expectedCash : null;

  return {
    id: row.id,
    user_id: row.user_id,
    user_name: row.user_name ?? undefined,
    opening_cash_cop: row.opening_cash_cop,
    closing_cash_cop: row.closing_cash_cop,
    expected_cash_cop: expectedCash,
    expenses_total_cop: expensesTotal,
    discrepancy_cop: discrepancy,
    status: row.status,
    opened_at: row.opened_at,
    closed_at: row.closed_at,
  };
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  // Prevent CSV formula injection (=, +, -, @)
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function createShiftsAndReportsRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.get('/shifts/current', authenticate, (_req, res) => {
    const row = db
      .prepare(
        `SELECT s.*, u.name AS user_name
         FROM cash_shifts s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.status = 'OPEN'
         ORDER BY s.opened_at DESC
         LIMIT 1`
      )
      .get() as unknown as ShiftRow | undefined;

    res.json({ shift: row ? hydrateShift(db, row) : null });
  });

  router.get('/shifts', authenticate, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT s.*, u.name AS user_name
         FROM cash_shifts s
         LEFT JOIN users u ON u.id = s.user_id
         ORDER BY s.opened_at DESC
         LIMIT 20`
      )
      .all() as unknown as ShiftRow[];

    res.json({ shifts: rows.map((r) => hydrateShift(db, r)) });
  });

  router.post('/shifts/open', authenticate, (req, res, next) => {
    try {
      const data = openShiftSchema.parse(req.body);
      const existingOpen = db
        .prepare(`SELECT id FROM cash_shifts WHERE status = 'OPEN' LIMIT 1`)
        .get() as { id: string } | undefined;

      if (existingOpen) {
        res.status(409).json({ error: 'A cash shift is already open', code: 'SHIFT_ALREADY_OPEN' });
        return;
      }

      const id = data.id ?? crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO cash_shifts (id, user_id, opening_cash_cop, closing_cash_cop, status, opened_at, closed_at)
        VALUES (?, ?, ?, NULL, 'OPEN', ?, NULL)
      `).run(id, req.user!.id, data.opening_cash_cop, now);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'SHIFT_OPENED',
        resource: `shifts/${id}`,
        ipAddress: getClientIp(req),
        details: { opening_cash_cop: data.opening_cash_cop },
      });

      const created = db
        .prepare(
          `SELECT s.*, u.name AS user_name FROM cash_shifts s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`
        )
        .get(id) as unknown as ShiftRow;

      res.status(201).json({ shift: hydrateShift(db, created) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/shifts/:id/close', authenticate, (req, res, next) => {
    try {
      const shiftId = String(req.params.id);
      const data = closeShiftSchema.parse(req.body);
      const row = db
        .prepare(`SELECT s.*, u.name AS user_name FROM cash_shifts s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`)
        .get(shiftId) as unknown as ShiftRow | undefined;

      if (!row) {
        res.status(404).json({ error: 'Shift not found', code: 'NOT_FOUND' });
        return;
      }
      if (row.status === 'CLOSED') {
        res.status(409).json({ error: 'Shift is already closed', code: 'SHIFT_CLOSED' });
        return;
      }

      if (req.user!.role !== 'ADMIN' && row.user_id !== req.user!.id) {
        logAuditEvent(db, {
          userId: req.user!.id,
          username: req.user!.username,
          action: 'ACCESS_DENIED',
          resource: `POST /api/shifts/${shiftId}/close`,
          ipAddress: getClientIp(req),
          details: { owner_id: row.user_id },
        });
        res.status(403).json({ error: 'You can only close your own shift', code: 'FORBIDDEN' });
        return;
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE cash_shifts SET closing_cash_cop = ?, status = 'CLOSED', closed_at = ? WHERE id = ?`).run(
        data.closing_cash_cop,
        now,
        shiftId
      );

      const updated = db
        .prepare(`SELECT s.*, u.name AS user_name FROM cash_shifts s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?`)
        .get(shiftId) as unknown as ShiftRow;
      const hydrated = hydrateShift(db, updated);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'SHIFT_CLOSED',
        resource: `shifts/${shiftId}`,
        ipAddress: getClientIp(req),
        details: {
          closing_cash_cop: data.closing_cash_cop,
          expected_cash_cop: hydrated.expected_cash_cop,
          discrepancy_cop: hydrated.discrepancy_cop,
        },
      });

      res.json({ shift: hydrated });
    } catch (err) {
      next(err);
    }
  });

  // Cash Register Expenses (Egresos de Caja)
  router.get('/expenses', authenticate, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT e.*, u.name AS user_name
         FROM cash_expenses e
         LEFT JOIN users u ON u.id = e.user_id
         ORDER BY e.created_at DESC
         LIMIT 100`
      )
      .all() as unknown as CashExpense[];
    res.json({ expenses: rows });
  });

  router.post('/expenses', authenticate, (req, res, next) => {
    try {
      const data = cashExpenseCreateSchema.parse(req.body);
      let shiftId: string | null = data.shift_id ?? null;
      if (!shiftId) {
        const openShift = db
          .prepare(`SELECT id FROM cash_shifts WHERE status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`)
          .get() as { id: string } | undefined;
        shiftId = openShift?.id ?? null;
      }

      const id = data.id ?? crypto.randomUUID();
      const now = new Date().toISOString();

      db.prepare(`
        INSERT OR IGNORE INTO cash_expenses (id, shift_id, user_id, category, description, amount_cop, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, shiftId, req.user!.id, data.category, data.description, data.amount_cop, now);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'CASH_EXPENSE_RECORDED',
        resource: `expenses/${id}`,
        ipAddress: getClientIp(req),
        details: { category: data.category, amount_cop: data.amount_cop, description: data.description },
      });

      const created = db
        .prepare(`SELECT e.*, u.name AS user_name FROM cash_expenses e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = ?`)
        .get(id) as unknown as CashExpense;
      res.status(201).json({ expense: created });
    } catch (err) {
      next(err);
    }
  });

  router.get('/reports/daily', authenticate, (req, res) => {
    const rawDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);

    const dayPrefix = `${rawDate}%`;

    const summary = db
      .prepare(
        `SELECT
           COUNT(*) AS total_orders,
           SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_orders,
           SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_orders,
           SUM(CASE WHEN sync_origin = 'OFFLINE' THEN 1 ELSE 0 END) AS offline_origin_orders,
           SUM(CASE WHEN source = 'PUBLIC_QR' THEN 1 ELSE 0 END) AS public_qr_orders,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total_cop ELSE 0 END), 0) AS gross_sales_cop,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN delivery_fee_cop ELSE 0 END), 0) AS delivery_fees_cop,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND payment_method = 'CASH' THEN total_cop ELSE 0 END), 0) AS cash_cop,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND payment_method = 'CARD' THEN total_cop ELSE 0 END), 0) AS card_cop,
           COALESCE(SUM(CASE WHEN status != 'CANCELLED' AND payment_method = 'TRANSFER' THEN total_cop ELSE 0 END), 0) AS transfer_cop
         FROM orders
         WHERE created_at LIKE ?`
      )
      .get(dayPrefix) as Record<string, number | null>;

    const expRow = db
      .prepare(`SELECT COALESCE(SUM(amount_cop), 0) AS exp_total FROM cash_expenses WHERE created_at LIKE ?`)
      .get(dayPrefix) as { exp_total: number };

    const topProducts = db
      .prepare(
        `SELECT
           oi.product_id,
           oi.product_name_es AS name_es,
           oi.product_name_en AS name_en,
           SUM(oi.quantity) AS quantity,
           SUM(oi.line_total_cop) AS revenue_cop
         FROM order_items oi
         INNER JOIN orders o ON o.id = oi.order_id
         WHERE o.created_at LIKE ? AND o.status != 'CANCELLED'
         GROUP BY oi.product_id, oi.product_name_es, oi.product_name_en
         ORDER BY quantity DESC, revenue_cop DESC
         LIMIT 6`
      )
      .all(dayPrefix) as DailyReport['top_products'];

    const gross = Number(summary.gross_sales_cop ?? 0);
    const expensesCop = Number(expRow.exp_total ?? 0);

    const report: DailyReport = {
      date: rawDate,
      total_orders: Number(summary.total_orders ?? 0),
      completed_orders: Number(summary.completed_orders ?? 0),
      cancelled_orders: Number(summary.cancelled_orders ?? 0),
      offline_origin_orders: Number(summary.offline_origin_orders ?? 0),
      public_qr_orders: Number(summary.public_qr_orders ?? 0),
      gross_sales_cop: gross,
      delivery_fees_cop: Number(summary.delivery_fees_cop ?? 0),
      expenses_cop: expensesCop,
      net_cash_flow_cop: gross - expensesCop,
      by_payment: {
        CASH: Number(summary.cash_cop ?? 0),
        CARD: Number(summary.card_cop ?? 0),
        TRANSFER: Number(summary.transfer_cop ?? 0),
      },
      top_products: topProducts.map((p) => ({
        ...p,
        quantity: Number(p.quantity),
        revenue_cop: Number(p.revenue_cop),
      })),
    };

    res.json({ report });
  });

  // Safe Excel-compatible CSV export with CSV formula injection defense
  router.get('/reports/daily.csv', authenticate, (req, res) => {
    const rawDate =
      typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);

    const rows = db
      .prepare(
        `SELECT order_number, created_at, customer_name, order_type, payment_method, subtotal_cop,
                discount_cop, delivery_fee_cop, total_cop, status, sync_origin, source, dian_cuds
         FROM orders
         WHERE created_at LIKE ?
         ORDER BY created_at DESC`
      )
      .all(`${rawDate}%`) as Array<Record<string, string | number>>;

    const headers = [
      'order_number',
      'created_at',
      'customer_name',
      'order_type',
      'payment_method',
      'subtotal_cop',
      'discount_cop',
      'delivery_fee_cop',
      'total_cop',
      'status',
      'sync_origin',
      'source',
      'dian_cuds',
    ];

    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sabor-barrio-ventas-${rawDate}.csv"`);
    res.send(`\uFEFF${csvLines.join('\r\n')}`);
  });

  return router;
}
