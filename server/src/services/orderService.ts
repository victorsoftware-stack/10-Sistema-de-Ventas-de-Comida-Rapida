import crypto from 'node:crypto';
import {
  QUICK_MODIFIERS,
  type AuthUser,
  type Order,
  type OrderItem,
  type OrderModifier,
  type OrderStatus,
} from '@sabor/shared';
import type { z } from 'zod';
import type { createOrderSchema } from '@sabor/shared';
import { type Db, runInTransaction } from '../db/connection.js';
import { logAuditEvent } from '../security/audit.js';

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

const modifierMap = new Map<string, OrderModifier>(QUICK_MODIFIERS.map((m) => [m.id, m]));

interface ProductRow {
  id: string;
  name_es: string;
  name_en: string;
  price_cop: number;
  available: number;
}

interface OrderRow {
  id: string;
  order_number: string;
  idempotency_key: string;
  user_id: string;
  cashier_name: string | null;
  shift_id: string | null;
  customer_name: string;
  order_type: Order['order_type'];
  payment_method: Order['payment_method'];
  subtotal_cop: number;
  discount_cop: number;
  total_cop: number;
  amount_paid_cop: number;
  change_cop: number;
  status: OrderStatus;
  notes: string;
  sync_origin: Order['sync_origin'];
  created_at: string;
  updated_at: string;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  product_name_es: string;
  product_name_en: string;
  quantity: number;
  unit_price_cop: number;
  modifiers_json: string;
  line_total_cop: number;
  notes: string;
}

export class BusinessRuleError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = 'BUSINESS_RULE_VIOLATION') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function hydrateOrders(db: Db, orderRows: OrderRow[]): Order[] {
  if (orderRows.length === 0) return [];
  const itemStmt = db.prepare(`SELECT * FROM order_items WHERE order_id = ?`);

  return orderRows.map((row) => {
    const itemRows = itemStmt.all(row.id) as unknown as OrderItemRow[];
    const items: OrderItem[] = itemRows.map((it) => ({
      id: it.id,
      order_id: it.order_id,
      product_id: it.product_id,
      product_name_es: it.product_name_es,
      product_name_en: it.product_name_en,
      quantity: it.quantity,
      unit_price_cop: it.unit_price_cop,
      modifiers: JSON.parse(it.modifiers_json || '[]') as OrderModifier[],
      line_total_cop: it.line_total_cop,
      notes: it.notes || undefined,
    }));

    return {
      id: row.id,
      order_number: row.order_number,
      idempotency_key: row.idempotency_key,
      user_id: row.user_id,
      cashier_name: row.cashier_name ?? undefined,
      shift_id: row.shift_id,
      customer_name: row.customer_name,
      order_type: row.order_type,
      payment_method: row.payment_method,
      subtotal_cop: row.subtotal_cop,
      discount_cop: row.discount_cop,
      total_cop: row.total_cop,
      amount_paid_cop: row.amount_paid_cop,
      change_cop: row.change_cop,
      status: row.status,
      notes: row.notes,
      sync_origin: row.sync_origin,
      sync_state: 'SYNCED',
      created_at: row.created_at,
      updated_at: row.updated_at,
      items,
    };
  });
}

export function findOrderById(db: Db, orderId: string): Order | null {
  const row = db
    .prepare(
      `SELECT o.*, u.name AS cashier_name
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.id = ?`
    )
    .get(orderId) as unknown as OrderRow | undefined;
  if (!row) return null;
  return hydrateOrders(db, [row])[0];
}

export function findOrderByIdempotencyKey(db: Db, key: string): Order | null {
  const row = db
    .prepare(
      `SELECT o.*, u.name AS cashier_name
       FROM orders o
       LEFT JOIN users u ON u.id = o.user_id
       WHERE o.idempotency_key = ?`
    )
    .get(key) as unknown as OrderRow | undefined;
  if (!row) return null;
  return hydrateOrders(db, [row])[0];
}

function generateOrderNumber(db: Db): string {
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number };
  const seq = Number(countRow.cnt) + 1;
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SB-${datePart}-${String(seq).padStart(4, '0')}-${rand}`;
}

/**
 * OWASP A04 (Insecure Design) & A08 (Data Integrity):
 * - Always recomputes prices, modifiers, discount caps, totals, and change from canonical server DB records.
 * - Guarantees idempotency via idempotency_key so offline retries never double-record a sale.
 */
export function createOrderCanonical(
  db: Db,
  user: AuthUser,
  input: CreateOrderInput,
  ipAddress: string
): { order: Order; duplicate: boolean } {
  const existing = findOrderByIdempotencyKey(db, input.idempotency_key);
  if (existing) {
    return { order: existing, duplicate: true };
  }

  return runInTransaction(db, () => {
    // Re-check inside write lock for race-safety
    const existingLocked = findOrderByIdempotencyKey(db, input.idempotency_key);
    if (existingLocked) {
      return { order: existingLocked, duplicate: true };
    }

    const productStmt = db.prepare(
      `SELECT id, name_es, name_en, price_cop, available FROM products WHERE id = ?`
    );

    let subtotalCop = 0;
    const computedItems: Array<{
      id: string;
      product_id: string;
      product_name_es: string;
      product_name_en: string;
      quantity: number;
      unit_price_cop: number;
      modifiers: OrderModifier[];
      line_total_cop: number;
      notes: string;
    }> = [];

    for (const item of input.items) {
      const prod = productStmt.get(item.product_id) as unknown as ProductRow | undefined;
      if (!prod) {
        throw new BusinessRuleError(`Product not found: ${item.product_id}`, 400, 'PRODUCT_NOT_FOUND');
      }
      if (!prod.available && input.sync_origin === 'ONLINE') {
        throw new BusinessRuleError(`Product unavailable: ${prod.name_es}`, 400, 'PRODUCT_UNAVAILABLE');
      }

      const uniqueModifierIds = Array.from(new Set(item.modifier_ids));
      const modifiers: OrderModifier[] = [];
      let modifiersUnitCop = 0;
      for (const modId of uniqueModifierIds) {
        const mod = modifierMap.get(modId);
        if (!mod) {
          throw new BusinessRuleError(`Invalid modifier: ${modId}`, 400, 'INVALID_MODIFIER');
        }
        modifiers.push(mod);
        modifiersUnitCop += mod.price_cop;
      }

      const canonicalUnitCop = prod.price_cop;
      const lineTotalCop = (canonicalUnitCop + modifiersUnitCop) * item.quantity;
      subtotalCop += lineTotalCop;

      computedItems.push({
        id: crypto.randomUUID(),
        product_id: prod.id,
        product_name_es: prod.name_es,
        product_name_en: prod.name_en,
        quantity: item.quantity,
        unit_price_cop: canonicalUnitCop,
        modifiers,
        line_total_cop: lineTotalCop,
        notes: item.notes ?? '',
      });
    }

    // OWASP A04: Role-capped discount policy (Cashier max 30%, Admin max 50%)
    const maxDiscountRatio = user.role === 'ADMIN' ? 0.5 : 0.3;
    const maxAllowedDiscount = Math.floor(subtotalCop * maxDiscountRatio);
    if (input.discount_cop > maxAllowedDiscount) {
      throw new BusinessRuleError(
        `Discount exceeds allowed limit (${Math.round(maxDiscountRatio * 100)}% max)`,
        400,
        'DISCOUNT_LIMIT_EXCEEDED'
      );
    }

    const totalCop = Math.max(0, subtotalCop - input.discount_cop);

    let amountPaidCop = input.amount_paid_cop;
    let changeCop = 0;
    if (input.payment_method === 'CASH') {
      if (amountPaidCop < totalCop) {
        throw new BusinessRuleError(
          'Cash amount paid cannot be less than canonical order total',
          400,
          'INSUFFICIENT_PAYMENT'
        );
      }
      changeCop = amountPaidCop - totalCop;
    } else {
      amountPaidCop = totalCop;
      changeCop = 0;
    }

    // Resolve open shift if available
    let shiftId: string | null = null;
    if (input.shift_id) {
      const shiftExists = db
        .prepare(`SELECT id FROM cash_shifts WHERE id = ?`)
        .get(input.shift_id) as { id: string } | undefined;
      if (shiftExists) {
        shiftId = shiftExists.id;
      }
    }
    if (!shiftId) {
      const openShift = db
        .prepare(`SELECT id FROM cash_shifts WHERE status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`)
        .get() as { id: string } | undefined;
      shiftId = openShift?.id ?? null;
    }

    const orderId = input.id ?? crypto.randomUUID();
    const orderNumber = generateOrderNumber(db);
    const now = new Date().toISOString();
    const createdAt = input.client_created_at ?? now;

    db.prepare(`
      INSERT INTO orders (
        id, order_number, idempotency_key, user_id, shift_id, customer_name,
        order_type, payment_method, subtotal_cop, discount_cop, total_cop,
        amount_paid_cop, change_cop, status, notes, sync_origin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', ?, ?, ?, ?)
    `).run(
      orderId,
      orderNumber,
      input.idempotency_key,
      user.id,
      shiftId,
      input.customer_name || 'Cliente Mostrador',
      input.order_type,
      input.payment_method,
      subtotalCop,
      input.discount_cop,
      totalCop,
      amountPaidCop,
      changeCop,
      input.notes ?? '',
      input.sync_origin,
      createdAt,
      now
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, product_id, product_name_es, product_name_en,
        quantity, unit_price_cop, modifiers_json, line_total_cop, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of computedItems) {
      insertItem.run(
        item.id,
        orderId,
        item.product_id,
        item.product_name_es,
        item.product_name_en,
        item.quantity,
        item.unit_price_cop,
        JSON.stringify(item.modifiers),
        item.line_total_cop,
        item.notes
      );
    }

    logAuditEvent(db, {
      userId: user.id,
      username: user.username,
      action: 'ORDER_CREATED',
      resource: `orders/${orderId}`,
      ipAddress,
      details: {
        order_number: orderNumber,
        total_cop: totalCop,
        payment_method: input.payment_method,
        sync_origin: input.sync_origin,
        items_count: computedItems.length,
      },
    });

    const created = findOrderById(db, orderId);
    if (!created) {
      throw new Error('Failed to load created order');
    }
    return { order: created, duplicate: false };
  });
}
