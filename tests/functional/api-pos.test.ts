import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppInstance } from '../../server/src/app.js';

describe('Functional: POS Full-Stack API Lifecycle (COP)', () => {
  let ctx: AppInstance;

  beforeEach(() => {
    ctx = createApp({
      nodeEnv: 'test',
      databasePath: ':memory:',
      loginRateLimitMax: 50,
    });
  });

  afterEach(() => {
    ctx.db.close();
  });

  async function loginAs(username: string, password: string) {
    const agent = request.agent(ctx.app);
    const res = await agent.post('/api/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return agent;
  }

  it('serves health check and seeded bilingual catalog with 6 categories and 24 items', async () => {
    const health = await request(ctx.app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const catalog = await request(ctx.app).get('/api/catalog');
    expect(catalog.status).toBe(200);
    expect(catalog.body.categories).toHaveLength(6);
    expect(catalog.body.products).toHaveLength(24);
    expect(catalog.body.products[0]).toHaveProperty('name_es');
    expect(catalog.body.products[0]).toHaveProperty('name_en');
    expect(catalog.body.products[0]).toHaveProperty('price_cop');
  });

  it('opens a cash shift, rings up an order with modifiers, progresses kitchen status, and reports daily COP totals', async () => {
    const cashier = await loginAs('cajero', 'BarrioCaja2026!');

    // 1. Open shift with $100.000 COP opening float
    const openRes = await cashier.post('/api/shifts/open').send({ opening_cash_cop: 100000 });
    expect(openRes.status).toBe(201);
    const shiftId = openRes.body.shift.id;

    // 2. Create order: 2x Clásica de Barrio ($16.500) + Extra Cheddar ($3.500) each = (16500+3500)*2 = $40.000 COP
    const orderRes = await cashier.post('/api/orders').send({
      idempotency_key: `idem-${crypto.randomUUID()}`,
      shift_id: shiftId,
      customer_name: 'Andrés Vecino',
      order_type: 'TAKEOUT',
      payment_method: 'CASH',
      discount_cop: 2000,
      amount_paid_cop: 50000,
      notes: 'Sin cebolla',
      items: [
        {
          product_id: 'prod-burger-clasica',
          quantity: 2,
          modifier_ids: ['mod-extra-cheese'],
          notes: 'Bien asada',
        },
      ],
    });

    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.subtotal_cop).toBe(40000);
    expect(orderRes.body.order.total_cop).toBe(38000);
    expect(orderRes.body.order.change_cop).toBe(12000);
    expect(orderRes.body.order.status).toBe('PREPARING');

    const orderId = orderRes.body.order.id;

    // 3. Kitchen progression: PREPARING -> READY -> COMPLETED
    const readyRes = await cashier.patch(`/api/orders/${orderId}/status`).send({ status: 'READY' });
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.order.status).toBe('READY');

    const doneRes = await cashier.patch(`/api/orders/${orderId}/status`).send({ status: 'COMPLETED' });
    expect(doneRes.status).toBe(200);
    expect(doneRes.body.order.status).toBe('COMPLETED');

    // 4. Daily report reflects exact sales
    const reportRes = await cashier.get('/api/reports/daily');
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.report.gross_sales_cop).toBe(38000);
    expect(reportRes.body.report.by_payment.CASH).toBe(38000);
    expect(reportRes.body.report.completed_orders).toBe(1);

    // 5. Close shift
    const closeRes = await cashier
      .post(`/api/shifts/${shiftId}/close`)
      .send({ closing_cash_cop: 138000 });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.shift.status).toBe('CLOSED');
    expect(closeRes.body.shift.expected_cash_cop).toBe(138000);
  });

  it('allows ADMIN to create, update prices, and delete/soft-disable menu items', async () => {
    const admin = await loginAs('admin', 'BarrioAdmin2026!');

    const created = await admin.post('/api/products').send({
      category_id: 'cat-burgers',
      name_es: 'Arepa Burger del Barrio',
      name_en: 'Barrio Arepa Burger',
      description_es: 'Carne a la parrilla en arepa de queso asada con hogao.',
      description_en: 'Flame-grilled beef inside a griddled cheese arepa.',
      price_cop: 18000,
      image_path: '/images/burger.svg',
      badge: 'new',
      available: true,
    });

    expect(created.status).toBe(201);
    const prodId = created.body.product.id;

    const updated = await admin.patch(`/api/products/${prodId}`).send({ price_cop: 19500 });
    expect(updated.status).toBe(200);
    expect(updated.body.product.price_cop).toBe(19500);
    expect(updated.body.product.version).toBe(2);

    const deleted = await admin.delete(`/api/products/${prodId}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.ok).toBe(true);
  });
});
