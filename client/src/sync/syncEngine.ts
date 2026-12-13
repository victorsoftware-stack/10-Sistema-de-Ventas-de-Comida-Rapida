import type {
  AuthUser,
  CashShift,
  Order,
  OrderItem,
  OrderModifier,
  OrderStatus,
  OrderType,
  PaymentMethod,
  Product,
} from '@sabor/shared';
import { calculateChangeCOP } from '@sabor/shared';
import { apiClient, isSimulatedOffline, NetworkOfflineError } from '../api/client';
import { getMeta, offlineDb, setMeta, type OutboxRecord } from '../db/offlineDb';

export interface LocalCartItemInput {
  product: Product;
  quantity: number;
  modifiers: OrderModifier[];
  notes?: string;
}

export interface CreateLocalOrderParams {
  user: AuthUser;
  shiftId: string | null;
  customerName: string;
  orderType: OrderType;
  paymentMethod: PaymentMethod;
  discountCop: number;
  amountPaidCop: number;
  notes: string;
  items: LocalCartItemInput[];
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function checkConnectivity(): Promise<boolean> {
  if (isSimulatedOffline()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    await apiClient.health();
    return true;
  } catch {
    return false;
  }
}

/**
 * Bootstraps local catalog from server if online; falls back seamlessly to IndexedDB if offline.
 */
export async function bootstrapCatalogOfflineFirst(): Promise<boolean> {
  try {
    const res = await apiClient.getCatalog();
    await offlineDb.transaction('rw', offlineDb.categories, offlineDb.products, async () => {
      await offlineDb.categories.clear();
      await offlineDb.categories.bulkPut(res.categories);
      await offlineDb.products.clear();
      await offlineDb.products.bulkPut(res.products);
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Local-First Order Checkout:
 * 1. Persists immediately in IndexedDB + syncOutbox so checkout works at 0ms even without internet.
 * 2. If online, immediately pushes to server and reconciles with canonical server order.
 */
export async function createOrderOfflineFirst(
  params: CreateLocalOrderParams
): Promise<{ order: Order; syncedImmediately: boolean }> {
  const orderId = makeUuid();
  const idempotencyKey = `idem-${orderId}`;
  const now = new Date().toISOString();
  const localNumber = `LOC-${now.slice(11, 19).replace(/:/g, '')}-${orderId.slice(0, 4).toUpperCase()}`;

  const orderItems: OrderItem[] = params.items.map((ci) => {
    const modSum = ci.modifiers.reduce((acc, m) => acc + m.price_cop, 0);
    return {
      id: makeUuid(),
      order_id: orderId,
      product_id: ci.product.id,
      product_name_es: ci.product.name_es,
      product_name_en: ci.product.name_en,
      quantity: ci.quantity,
      unit_price_cop: ci.product.price_cop,
      modifiers: ci.modifiers,
      line_total_cop: (ci.product.price_cop + modSum) * ci.quantity,
      notes: ci.notes?.trim() || undefined,
    };
  });

  const subtotalCop = orderItems.reduce((sum, i) => sum + i.line_total_cop, 0);
  const totalCop = Math.max(0, subtotalCop - params.discountCop);
  const paidCop = params.paymentMethod === 'CASH' ? params.amountPaidCop : totalCop;
  const changeCop = params.paymentMethod === 'CASH' ? calculateChangeCOP(totalCop, paidCop) : 0;

  const isCurrentlyOffline = isSimulatedOffline() || (typeof navigator !== 'undefined' && !navigator.onLine);

  const localOrder: Order = {
    id: orderId,
    order_number: localNumber,
    idempotency_key: idempotencyKey,
    user_id: params.user.id,
    cashier_name: params.user.name,
    shift_id: params.shiftId,
    customer_name: params.customerName.trim() || 'Cliente Mostrador',
    order_type: params.orderType,
    payment_method: params.paymentMethod,
    subtotal_cop: subtotalCop,
    discount_cop: params.discountCop,
    total_cop: totalCop,
    amount_paid_cop: paidCop,
    change_cop: changeCop,
    status: 'PREPARING',
    notes: params.notes.trim(),
    sync_origin: isCurrentlyOffline ? 'OFFLINE' : 'ONLINE',
    sync_state: 'PENDING',
    created_at: now,
    updated_at: now,
    items: orderItems,
  };

  const serverPayload = {
    id: orderId,
    idempotency_key: idempotencyKey,
    shift_id: params.shiftId,
    customer_name: localOrder.customer_name,
    order_type: localOrder.order_type,
    payment_method: localOrder.payment_method,
    discount_cop: localOrder.discount_cop,
    amount_paid_cop: localOrder.amount_paid_cop,
    notes: localOrder.notes,
    sync_origin: localOrder.sync_origin,
    client_created_at: now,
    items: params.items.map((ci) => ({
      product_id: ci.product.id,
      quantity: ci.quantity,
      modifier_ids: ci.modifiers.map((m) => m.id),
      notes: ci.notes?.trim() || '',
    })),
  };

  // Step 1: Commit locally FIRST (zero data loss if internet cuts mid-request)
  const outboxRecord: OutboxRecord = {
    op_id: `op-order-${orderId}`,
    entity: 'ORDER',
    payload: serverPayload,
    status: 'PENDING',
    retries: 0,
    created_at: now,
  };

  await offlineDb.transaction('rw', offlineDb.orders, offlineDb.syncOutbox, async () => {
    await offlineDb.orders.put(localOrder);
    await offlineDb.syncOutbox.put(outboxRecord);
  });

  // Step 2: If online, try immediate online write so ticket shows canonical server number
  if (!isCurrentlyOffline) {
    try {
      const res = await apiClient.createOrder(serverPayload);
      const canonical: Order = { ...res.order, sync_state: 'SYNCED' };
      await offlineDb.transaction('rw', offlineDb.orders, offlineDb.syncOutbox, async () => {
        await offlineDb.orders.put(canonical);
        await offlineDb.syncOutbox.delete(outboxRecord.op_id);
      });
      return { order: canonical, syncedImmediately: true };
    } catch (err) {
      if (!(err instanceof NetworkOfflineError)) {
        // Server rejected business rule (e.g., discount over limit) -> rollback local optimistic record
        await offlineDb.transaction('rw', offlineDb.orders, offlineDb.syncOutbox, async () => {
          await offlineDb.orders.delete(orderId);
          await offlineDb.syncOutbox.delete(outboxRecord.op_id);
        });
        throw err;
      }
      // Network failed mid-flight -> mark origin as OFFLINE and keep safely queued in IndexedDB!
      const fallbackOffline: Order = { ...localOrder, sync_origin: 'OFFLINE', sync_state: 'PENDING' };
      await offlineDb.orders.put(fallbackOffline);
      return { order: fallbackOffline, syncedImmediately: false };
    }
  }

  return { order: localOrder, syncedImmediately: false };
}

export async function updateOrderStatusOfflineFirst(orderId: string, status: OrderStatus): Promise<void> {
  const existing = await offlineDb.orders.get(orderId);
  const now = new Date().toISOString();
  if (existing) {
    await offlineDb.orders.put({
      ...existing,
      status,
      updated_at: now,
      sync_state: 'PENDING',
    });
  }

  const opId = `op-status-${orderId}-${Date.now()}`;
  await offlineDb.syncOutbox.put({
    op_id: opId,
    entity: 'ORDER_STATUS',
    payload: { order_id: orderId, status },
    status: 'PENDING',
    retries: 0,
    created_at: now,
  });

  if (!isSimulatedOffline() && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const res = await apiClient.updateOrderStatus(orderId, status);
      await offlineDb.transaction('rw', offlineDb.orders, offlineDb.syncOutbox, async () => {
        await offlineDb.orders.put({ ...res.order, sync_state: 'SYNCED' });
        await offlineDb.syncOutbox.delete(opId);
      });
    } catch (err) {
      if (!(err instanceof NetworkOfflineError)) {
        // Revert optimistic update on authorization/business rejection
        if (existing) await offlineDb.orders.put(existing);
        await offlineDb.syncOutbox.delete(opId);
        throw err;
      }
    }
  }
}

export async function openShiftOfflineFirst(user: AuthUser, openingCashCop: number): Promise<CashShift> {
  const shiftId = makeUuid();
  const now = new Date().toISOString();
  const localShift: CashShift = {
    id: shiftId,
    user_id: user.id,
    user_name: user.name,
    opening_cash_cop: openingCashCop,
    closing_cash_cop: null,
    expected_cash_cop: openingCashCop,
    status: 'OPEN',
    opened_at: now,
    closed_at: null,
  };

  const opId = `op-shift-${shiftId}`;
  await offlineDb.transaction('rw', offlineDb.cashShifts, offlineDb.syncOutbox, async () => {
    await offlineDb.cashShifts.put(localShift);
    await offlineDb.syncOutbox.put({
      op_id: opId,
      entity: 'CASH_SHIFT',
      payload: { id: shiftId, opening_cash_cop: openingCashCop },
      status: 'PENDING',
      retries: 0,
      created_at: now,
    });
  });

  if (!isSimulatedOffline() && (typeof navigator === 'undefined' || navigator.onLine)) {
    try {
      const res = await apiClient.openShift(openingCashCop, shiftId);
      await offlineDb.transaction('rw', offlineDb.cashShifts, offlineDb.syncOutbox, async () => {
        await offlineDb.cashShifts.put(res.shift);
        await offlineDb.syncOutbox.delete(opId);
      });
      return res.shift;
    } catch (err) {
      if (!(err instanceof NetworkOfflineError)) {
        await offlineDb.cashShifts.delete(shiftId);
        await offlineDb.syncOutbox.delete(opId);
        throw err;
      }
    }
  }

  return localShift;
}

export interface SyncRunSummary {
  online: boolean;
  pushedApplied: number;
  pushedDuplicates: number;
  pushedRejected: number;
  pulledOrders: number;
  pulledProducts: number;
  serverTime?: string;
}

let activeSyncPromise: Promise<SyncRunSummary> | null = null;

/**
 * Full Offline -> Online Bidirectional Sync Engine:
 * 1. Pushes all PENDING operations from IndexedDB syncOutbox to POST /api/sync/push.
 * 2. Reconciles server responses (APPLIED / DUPLICATE / REJECTED).
 * 3. Pulls latest catalog, orders, and active shift via GET /api/sync/pull.
 */
export async function syncWithServer(): Promise<SyncRunSummary> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const online = await checkConnectivity();
    if (!online) {
      return {
        online: false,
        pushedApplied: 0,
        pushedDuplicates: 0,
        pushedRejected: 0,
        pulledOrders: 0,
        pulledProducts: 0,
      };
    }

    let pushedApplied = 0;
    let pushedDuplicates = 0;
    let pushedRejected = 0;

    // 1. Push pending outbox records in chronological order
    const pendingOps = await offlineDb.syncOutbox
      .where('status')
      .equals('PENDING')
      .sortBy('created_at');

    if (pendingOps.length > 0) {
      const pushRes = await apiClient.syncPush(
        pendingOps.map((op) => ({
          op_id: op.op_id,
          entity: op.entity,
          payload: op.payload,
          created_at: op.created_at,
        }))
      );

      for (const result of pushRes.results) {
        if (result.status === 'APPLIED' || result.status === 'DUPLICATE') {
          if (result.status === 'APPLIED') pushedApplied++;
          else pushedDuplicates++;

          await offlineDb.transaction('rw', offlineDb.orders, offlineDb.syncOutbox, async () => {
            if (result.server_order) {
              await offlineDb.orders.put({ ...result.server_order, sync_state: 'SYNCED' });
            }
            await offlineDb.syncOutbox.delete(result.op_id);
          });
        } else {
          pushedRejected++;
          const orig = await offlineDb.syncOutbox.get(result.op_id);
          if (orig) {
            await offlineDb.syncOutbox.put({
              ...orig,
              status: 'FAILED',
              retries: orig.retries + 1,
              last_error: result.error,
            });
          }
        }
      }
    }

    // 2. Pull latest server state (catalog, orders, active shift)
    const lastSync = await getMeta<string>('last_sync_at');
    const pullRes = await apiClient.syncPull(lastSync ? null : null); // Pull full snapshot to stay 100% consistent across devices

    await offlineDb.transaction(
      'rw',
      offlineDb.categories,
      offlineDb.products,
      offlineDb.orders,
      offlineDb.cashShifts,
      async () => {
        if (pullRes.categories.length > 0) {
          await offlineDb.categories.clear();
          await offlineDb.categories.bulkPut(pullRes.categories);
        }
        if (pullRes.products.length > 0) {
          await offlineDb.products.clear();
          await offlineDb.products.bulkPut(pullRes.products);
        }
        // Merge server orders while preserving any still-pending local orders
        for (const srvOrder of pullRes.orders) {
          const local = await offlineDb.orders.get(srvOrder.id);
          if (!local || local.sync_state !== 'PENDING') {
            await offlineDb.orders.put({ ...srvOrder, sync_state: 'SYNCED' });
          }
        }
        if (pullRes.active_shift) {
          await offlineDb.cashShifts.put(pullRes.active_shift);
        }
      }
    );

    await setMeta('last_sync_at', pullRes.server_time);

    return {
      online: true,
      pushedApplied,
      pushedDuplicates,
      pushedRejected,
      pulledOrders: pullRes.orders.length,
      pulledProducts: pullRes.products.length,
      serverTime: pullRes.server_time,
    };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
