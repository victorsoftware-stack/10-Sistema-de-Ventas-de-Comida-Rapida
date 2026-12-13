import 'fake-indexeddb/auto';
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, type AppInstance } from '../../server/src/app.js';
import { offlineDb } from '../../client/src/db/offlineDb.js';
import { setSimulatedOfflineFlag } from '../../client/src/api/client.js';
import { createOrderOfflineFirst, syncWithServer } from '../../client/src/sync/syncEngine.js';

describe('Functional: Offline-First -> Online Synchronization Architecture', () => {
  let ctx: AppInstance;

  beforeEach(async () => {
    ctx = createApp({
      nodeEnv: 'test',
      databasePath: ':memory:',
      loginRateLimitMax: 50,
    });
    await offlineDb.categories.clear();
    await offlineDb.products.clear();
    await offlineDb.orders.clear();
    await offlineDb.cashShifts.clear();
    await offlineDb.syncOutbox.clear();
    await offlineDb.meta.clear();
    setSimulatedOfflineFlag(false);
  });

  afterEach(() => {
    ctx.db.close();
    vi.unstubAllGlobals();
    setSimulatedOfflineFlag(false);
  });

  it('pushes queued offline orders idempotently and pulls synchronized catalog + orders', async () => {
    const agent = request.agent(ctx.app);
    await agent.post('/api/auth/login').send({ username: 'cajero', password: 'BarrioCaja2026!' });

    const orderId = crypto.randomUUID();
    const idempotencyKey = `offline-idem-${orderId}`;
    const opPayload = {
      operations: [
        {
          op_id: `op-${orderId}`,
          entity: 'ORDER',
          created_at: new Date().toISOString(),
          payload: {
            id: orderId,
            idempotency_key: idempotencyKey,
            customer_name: 'Cliente Sin Internet',
            order_type: 'DELIVERY',
            payment_method: 'TRANSFER',
            discount_cop: 0,
            amount_paid_cop: 22000,
            notes: 'Pedido tomado durante corte de internet',
            items: [{ product_id: 'prod-salchi-suprema', quantity: 1, modifier_ids: [] }],
          },
        },
      ],
    };

    // First push -> APPLIED
    const push1 = await agent.post('/api/sync/push').send(opPayload);
    expect(push1.status).toBe(200);
    expect(push1.body.results[0].status).toBe('APPLIED');
    expect(push1.body.results[0].server_order.sync_origin).toBe('OFFLINE');
    expect(push1.body.results[0].server_order.total_cop).toBe(22000);

    // Retry same push (simulating flaky reconnection) -> DUPLICATE (zero duplicate sales!)
    const push2 = await agent.post('/api/sync/push').send(opPayload);
    expect(push2.status).toBe(200);
    expect(push2.body.results[0].status).toBe('DUPLICATE');

    // Pull verifies exactly 1 order in central DB
    const pullRes = await agent.get('/api/sync/pull');
    expect(pullRes.status).toBe(200);
    expect(pullRes.body.orders).toHaveLength(1);
    expect(pullRes.body.orders[0].id).toBe(orderId);
    expect(pullRes.body.products).toHaveLength(24);
  });

  it('persists a sale locally in IndexedDB while Offline and automatically drains Outbox once Online', async () => {
    // Seed local IndexedDB catalog
    const catalogRes = await request(ctx.app).get('/api/catalog');
    await offlineDb.categories.bulkPut(catalogRes.body.categories);
    await offlineDb.products.bulkPut(catalogRes.body.products);

    const burger = await offlineDb.products.get('prod-burger-clasica');
    expect(burger).toBeDefined();

    // 1. Go OFFLINE and ring up a cash sale
    setSimulatedOfflineFlag(true);
    const { order: offlineOrder, syncedImmediately } = await createOrderOfflineFirst({
      user: {
        id: '22222222-2222-4222-8222-222222222222',
        username: 'cajero',
        name: 'Camila Cajera',
        role: 'CASHIER',
      },
      shiftId: null,
      customerName: 'Vecina Offline',
      orderType: 'DINE_IN',
      paymentMethod: 'CASH',
      discountCop: 0,
      amountPaidCop: 20000,
      notes: 'Creado offline',
      items: [{ product: burger!, quantity: 1, modifiers: [] }],
    });

    expect(syncedImmediately).toBe(false);
    expect(offlineOrder.sync_origin).toBe('OFFLINE');
    expect(offlineOrder.sync_state).toBe('PENDING');
    expect(offlineOrder.change_cop).toBe(3500);

    const pendingBefore = await offlineDb.syncOutbox.where('status').equals('PENDING').count();
    expect(pendingBefore).toBe(1);

    // 2. Come back ONLINE and wire fetch directly to our live Express app via supertest
    const agent = request.agent(ctx.app);
    await agent.post('/api/auth/login').send({ username: 'cajero', password: 'BarrioCaja2026!' });

    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const method = (init?.method || 'GET').toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
      let req = agent[method](url);
      if (init?.body) {
        req = req.send(JSON.parse(String(init.body)));
      }
      const res = await req;
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        text: async () => JSON.stringify(res.body),
      } as Response;
    });

    setSimulatedOfflineFlag(false);
    const summary = await syncWithServer();

    expect(summary.online).toBe(true);
    expect(summary.pushedApplied).toBe(1);
    expect(summary.pushedRejected).toBe(0);

    // Outbox is drained and local IndexedDB order is now SYNCED with server order number
    const pendingAfter = await offlineDb.syncOutbox.where('status').equals('PENDING').count();
    expect(pendingAfter).toBe(0);

    const syncedLocalOrder = await offlineDb.orders.get(offlineOrder.id);
    expect(syncedLocalOrder?.sync_state).toBe('SYNCED');
    expect(syncedLocalOrder?.order_number.startsWith('SB-')).toBe(true);
  });
});
