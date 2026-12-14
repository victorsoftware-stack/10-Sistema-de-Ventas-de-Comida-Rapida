import crypto from 'node:crypto';
import {
  QUICK_MODIFIERS,
  type AuthUser,
  type DeliveryStatus,
  type Order,
  type OrderItem,
  type OrderModifier,
  type OrderSource,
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
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  delivery_neighborhood: string;
  delivery_fee_cop: number;
  driver_name: string;
  delivery_status: DeliveryStatus;
  source: OrderSource;
  dian_cuds: string;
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
      customer_id: row.customer_id,
      customer_name: row.customer_name,
      customer_phone: row.customer_phone || undefined,
      delivery_address: row.delivery_address || undefined,
      delivery_neighborhood: row.delivery_neighborhood || undefined,
      delivery_fee_cop: row.delivery_fee_cop || 0,
      driver_name: row.driver_name || undefined,
      delivery_status: row.delivery_status || 'NONE',
      source: row.source || 'POS',
      dian_cuds: row.dian_cuds || undefined,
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
  const prefixRow = db.prepare(`SELECT dian_prefix FROM business_settings WHERE id = 1`).get() as
    | { dian_prefix: string }
    | undefined;
  const prefix = (prefixRow?.dian_prefix || 'SB').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'SB';
  const countRow = db.prepare(`SELECT COUNT(*) AS cnt FROM orders`).get() as { cnt: number };
  const seq = Number(countRow.cnt) + 1;
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${String(seq).padStart(4, '0')}-${rand}`;
}

function generateDianCuds(db: Db, orderNumber: string, totalCop: number, timestamp: string): string {
  const settings = db.prepare(`SELECT nit FROM business_settings WHERE id = 1`).get() as
    | { nit: string }
    | undefined;
  const nit = settings?.nit || '901.458.221-7';
  return crypto
    .createHash('sha384')
    .update(`${nit}|${orderNumber}|${totalCop}|${timestamp}`)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase();
}

/**
 * Deducts (sign = -1) or restores (sign = +1) ingredient stock based on product_recipes.
 */
export function adjustIngredientsForOrderItems(
  db: Db,
  items: Array<{ product_id: string; quantity: number }>,
  direction: 'DEDUCT' | 'RESTORE'
): void {
  const recipeStmt = db.prepare(
    `SELECT ingredient_id, quantity_needed FROM product_recipes WHERE product_id = ?`
  );
  const updateIng = db.prepare(`
    UPDATE ingredients
    SET stock_qty = MAX(0, ROUND(stock_qty + ?, 2)), updated_at = ?
    WHERE id = ?
  `);
  const now = new Date().toISOString();
  const mult = direction === 'DEDUCT' ? -1 : 1;

  for (const item of items) {
    const recipes = recipeStmt.all(item.product_id) as Array<{
      ingredient_id: string;
      quantity_needed: number;
    }>;
    for (const r of recipes) {
      updateIng.run(mult * r.quantity_needed * item.quantity, now, r.ingredient_id);
    }
  }
}

export function createOrderCanonical(
  db: Db,
  user: AuthUser,
  input: CreateOrderInput,
  ipAddress: string,
  source: OrderSource = 'POS'
): { order: Order; duplicate: boolean } {
  const existing = findOrderByIdempotencyKey(db, input.idempotency_key);
  if (existing) {
    return { order: existing, duplicate: true };
  }

  return runInTransaction(db, () => {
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

    // OWASP A04: Role-capped discount policy (Public QR = 0%, Cashier max 30%, Admin max 50%)
    const maxDiscountRatio = source === 'PUBLIC_QR' ? 0 : user.role === 'ADMIN' ? 0.5 : 0.3;
    const maxAllowedDiscount = Math.floor(subtotalCop * maxDiscountRatio);
    if (input.discount_cop > maxAllowedDiscount) {
      throw new BusinessRuleError(
        `Discount exceeds allowed limit (${Math.round(maxDiscountRatio * 100)}% max)`,
        400,
        'DISCOUNT_LIMIT_EXCEEDED'
      );
    }

    const deliveryFeeCop = input.order_type === 'DELIVERY' ? Math.max(0, input.delivery_fee_cop || 0) : 0;
    const totalCop = Math.max(0, subtotalCop - input.discount_cop + deliveryFeeCop);

    let amountPaidCop = input.amount_paid_cop;
    let changeCop = 0;
    if (input.payment_method === 'CASH' && source === 'POS') {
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
      const shiftExists = db.prepare(`SELECT id FROM cash_shifts WHERE id = ?`).get(input.shift_id) as
        | { id: string }
        | undefined;
      if (shiftExists) shiftId = shiftExists.id;
    }
    if (!shiftId) {
      const openShift = db
        .prepare(`SELECT id FROM cash_shifts WHERE status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`)
        .get() as { id: string } | undefined;
      shiftId = openShift?.id ?? null;
    }

    const now = new Date().toISOString();

    // Upsert / update CRM customer if phone or customer_id provided
    let resolvedCustomerId: string | null = input.customer_id ?? null;
    const cleanPhone = (input.customer_phone ?? '').trim();
    if (!resolvedCustomerId && cleanPhone.length >= 7) {
      const foundCust = db
        .prepare(`SELECT id FROM customers WHERE phone = ?`)
        .get(cleanPhone) as { id: string } | undefined;
      if (foundCust) {
        resolvedCustomerId = foundCust.id;
      } else if (input.customer_name && input.customer_name !== 'Cliente Mostrador') {
        resolvedCustomerId = crypto.randomUUID();
        db.prepare(`
          INSERT INTO customers (id, name, phone, address, neighborhood, delivery_fee_cop, orders_count, total_spent_cop, notes, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 0, 0, '', ?)
        `).run(
          resolvedCustomerId,
          input.customer_name,
          cleanPhone,
          input.delivery_address ?? '',
          input.delivery_neighborhood ?? '',
          deliveryFeeCop || 4000,
          now
        );
      }
    }

    if (resolvedCustomerId) {
      const custExists = db.prepare(`SELECT id FROM customers WHERE id = ?`).get(resolvedCustomerId);
      if (custExists) {
        db.prepare(`
          UPDATE customers
          SET orders_count = orders_count + 1,
              total_spent_cop = total_spent_cop + ?,
              address = CASE WHEN ? != '' THEN ? ELSE address END,
              neighborhood = CASE WHEN ? != '' THEN ? ELSE neighborhood END,
              updated_at = ?
          WHERE id = ?
        `).run(
          totalCop,
          input.delivery_address ?? '',
          input.delivery_address ?? '',
          input.delivery_neighborhood ?? '',
          input.delivery_neighborhood ?? '',
          now,
          resolvedCustomerId
        );
      } else {
        resolvedCustomerId = null;
      }
    }

    const orderId = input.id ?? crypto.randomUUID();
    const orderNumber = generateOrderNumber(db);
    const createdAt = input.client_created_at ?? now;
    const dianCuds = generateDianCuds(db, orderNumber, totalCop, createdAt);
    const deliveryStatus: DeliveryStatus = input.order_type === 'DELIVERY' ? 'PENDING_DISPATCH' : 'NONE';

    db.prepare(`
      INSERT INTO orders (
        id, order_number, idempotency_key, user_id, shift_id, customer_id, customer_name,
        customer_phone, delivery_address, delivery_neighborhood, delivery_fee_cop, driver_name,
        delivery_status, source, dian_cuds, order_type, payment_method, subtotal_cop, discount_cop,
        total_cop, amount_paid_cop, change_cop, status, notes, sync_origin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PREPARING', ?, ?, ?, ?)
    `).run(
      orderId,
      orderNumber,
      input.idempotency_key,
      user.id,
      shiftId,
      resolvedCustomerId,
      input.customer_name || 'Cliente Mostrador',
      cleanPhone,
      input.delivery_address ?? '',
      input.delivery_neighborhood ?? '',
      deliveryFeeCop,
      input.driver_name ?? '',
      deliveryStatus,
      source,
      dianCuds,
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

    // Automatically deduct recipe ingredients from stock
    adjustIngredientsForOrderItems(db, computedItems, 'DEDUCT');

    logAuditEvent(db, {
      userId: user.id,
      username: user.username,
      action: source === 'PUBLIC_QR' ? 'PUBLIC_QR_ORDER_CREATED' : 'ORDER_CREATED',
      resource: `orders/${orderId}`,
      ipAddress,
      details: {
        order_number: orderNumber,
        total_cop: totalCop,
        delivery_fee_cop: deliveryFeeCop,
        payment_method: input.payment_method,
        sync_origin: input.sync_origin,
        source,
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
