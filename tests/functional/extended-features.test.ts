import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppInstance } from '../../server/src/app.js';
import { getUploadsDir } from '../../server/src/routes/uploads.js';
import { buildEscPosReceiptBytes } from '../../client/src/utils/escpos.js';

describe('Functional: Production Suite (Inventory, Expenses/Arqueo, CRM/Delivery, Public QR Menu, Uploads, Users, ESC/POS)', () => {
  let ctx: AppInstance;
  const createdUploadFiles: string[] = [];

  beforeEach(() => {
    ctx = createApp({
      nodeEnv: 'test',
      databasePath: ':memory:',
      loginRateLimitMax: 50,
    });
  });

  afterEach(() => {
    ctx.db.close();
    for (const f of createdUploadFiles.splice(0)) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {}
      }
    }
  });

  async function loginAs(username: string, password: string) {
    const agent = request.agent(ctx.app);
    const res = await agent.post('/api/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    return agent;
  }

  it('automatically deducts recipe ingredients on sale and restores stock when cancelled', async () => {
    const admin = await loginAs('admin', 'BarrioAdmin2026!');

    const beforeRes = await admin.get('/api/ingredients');
    const beefBefore = beforeRes.body.ingredients.find((i: { id: string }) => i.id === 'ing-carne-smash').stock_qty;

    // Doble Smash Cheddar uses 2x ing-carne-smash -> ordering qty 3 deducts 6 patties
    const orderRes = await admin.post('/api/orders').send({
      idempotency_key: `inv-${crypto.randomUUID()}`,
      customer_name: 'Stock Test',
      order_type: 'DINE_IN',
      payment_method: 'CARD',
      amount_paid_cop: 70500,
      items: [{ product_id: 'prod-burger-doble-smash', quantity: 3, modifier_ids: [] }],
    });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.dian_cuds).toHaveLength(32);

    const midRes = await admin.get('/api/ingredients');
    const beefMid = midRes.body.ingredients.find((i: { id: string }) => i.id === 'ing-carne-smash').stock_qty;
    expect(beefMid).toBe(beefBefore - 6);

    // Cancelling restores all 6 patties
    const cancelRes = await admin
      .patch(`/api/orders/${orderRes.body.order.id}/status`)
      .send({ status: 'CANCELLED' });
    expect(cancelRes.status).toBe(200);

    const afterRes = await admin.get('/api/ingredients');
    const beefAfter = afterRes.body.ingredients.find((i: { id: string }) => i.id === 'ing-carne-smash').stock_qty;
    expect(beefAfter).toBe(beefBefore);
  });

  it('tracks cash expenses, calculates exact shift arqueo & discrepancy, and exports safe CSV', async () => {
    const cashier = await loginAs('cajero', 'BarrioCaja2026!');

    const shiftRes = await cashier.post('/api/shifts/open').send({ opening_cash_cop: 100000 });
    expect(shiftRes.status).toBe(201);
    const shiftId = shiftRes.body.shift.id;

    // Cash sale of $16.500 COP
    await cashier.post('/api/orders').send({
      idempotency_key: `arq-${crypto.randomUUID()}`,
      shift_id: shiftId,
      customer_name: '=CMD()Vecino',
      order_type: 'TAKEOUT',
      payment_method: 'CASH',
      amount_paid_cop: 20000,
      items: [{ product_id: 'prod-burger-clasica', quantity: 1, modifier_ids: [] }],
    });

    // Cash expense of $12.000 COP for ice bags
    const expRes = await cashier.post('/api/expenses').send({
      shift_id: shiftId,
      category: 'SUPPLIES',
      description: 'Bolsas de hielo',
      amount_cop: 12000,
    });
    expect(expRes.status).toBe(201);

    // Expected cash = 100.000 + 16.500 - 12.000 = 104.500; Closing with 105.000 -> +500 surplus
    const closeRes = await cashier.post(`/api/shifts/${shiftId}/close`).send({ closing_cash_cop: 105000 });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.shift.expected_cash_cop).toBe(104500);
    expect(closeRes.body.shift.expenses_total_cop).toBe(12000);
    expect(closeRes.body.shift.discrepancy_cop).toBe(500);

    // Export CSV neutralizes formula injection (=CMD() -> '=CMD())
    const csvRes = await cashier.get('/api/reports/daily.csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=CMD()Vecino");
  });

  it('serves Public Digital QR Menu without auth and submits self-orders to kitchen with canonical pricing', async () => {
    const menuRes = await request(ctx.app).get('/api/public/menu');
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.products).toHaveLength(24);
    expect(menuRes.body.products[0].image_path).toMatch(/^\/images\/.+\.jpg$/);

    const qrOrder = await request(ctx.app).post('/api/public/orders').send({
      idempotency_key: `qr-${crypto.randomUUID()}`,
      customer_name: 'Sofía Mesa 4',
      customer_phone: '3112223344',
      delivery_address: 'Calle 50 #20-10',
      delivery_neighborhood: 'La Floresta',
      order_type: 'DELIVERY',
      payment_method: 'TRANSFER',
      notes: 'Salsa aparte',
      items: [{ product_id: 'prod-combo-barrio', quantity: 1, modifier_ids: [] }],
    });
    expect(qrOrder.status).toBe(201);
    // $24.900 combo + $4.000 default delivery fee = $28.900 COP
    expect(qrOrder.body.order.total_cop).toBe(28900);
    expect(qrOrder.body.order.delivery_fee_cop).toBe(4000);

    // Admin dispatches driver on the delivery order
    const admin = await loginAs('admin', 'BarrioAdmin2026!');
    const dispatchRes = await admin
      .patch(`/api/orders/${qrOrder.body.order.id}/delivery`)
      .send({ driver_name: 'Mateo Moto', delivery_status: 'ON_THE_WAY' });
    expect(dispatchRes.status).toBe(200);
    expect(dispatchRes.body.order.driver_name).toBe('Mateo Moto');
    expect(dispatchRes.body.order.delivery_status).toBe('ON_THE_WAY');
  });

  it('validates & stores real PNG dish uploads, manages staff users, updates DIAN settings, and exports SQLite backup', async () => {
    const admin = await loginAs('admin', 'BarrioAdmin2026!');

    // Valid 1x1 PNG binary
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const uploadRes = await admin
      .post('/api/uploads/product-image')
      .send({ data_url: `data:image/png;base64,${tinyPngBase64}` });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.image_path).toMatch(/^\/uploads\/dish-.+\.png$/);
    createdUploadFiles.push(path.join(getUploadsDir(ctx.config), path.basename(uploadRes.body.image_path)));

    // Create new cashier user and sign in + change password
    const newUser = await admin.post('/api/users').send({
      username: 'elena.caja',
      name: 'Elena Cajera',
      role: 'CASHIER',
      password: 'TempPassword2026!',
    });
    expect(newUser.status).toBe(201);

    const elena = await loginAs('elena.caja', 'TempPassword2026!');
    const pwdChange = await elena.post('/api/auth/change-password').send({
      current_password: 'TempPassword2026!',
      new_password: 'ElenaStrong2026!',
    });
    expect(pwdChange.status).toBe(200);

    // Update settings & download SQLite backup
    const setRes = await admin.patch('/api/settings').send({ nequi_number: '3129998877', dian_prefix: 'SDB' });
    expect(setRes.status).toBe(200);
    expect(setRes.body.settings.nequi_number).toBe('3129998877');

    const backupRes = await admin.get('/api/admin/backup/download');
    expect(backupRes.status).toBe(200);
    expect(backupRes.headers['content-disposition']).toContain('.sqlite');
  });

  it('syncs offline CASH_EXPENSE and CLOSE_SHIFT mutations via /api/sync/push and builds ESC/POS 58mm bytes', async () => {
    const cashier = await loginAs('cajero', 'BarrioCaja2026!');
    const shiftId = crypto.randomUUID();
    const expId = crypto.randomUUID();
    const now = new Date().toISOString();

    const pushRes = await cashier.post('/api/sync/push').send({
      operations: [
        { op_id: `op-sh-${shiftId}`, entity: 'CASH_SHIFT', created_at: now, payload: { id: shiftId, opening_cash_cop: 80000 } },
        {
          op_id: `op-ex-${expId}`,
          entity: 'CASH_EXPENSE',
          created_at: now,
          payload: { id: expId, shift_id: shiftId, category: 'DELIVERY', description: 'Pago domiciliario', amount_cop: 8000 },
        },
        {
          op_id: `op-cl-${shiftId}`,
          entity: 'CLOSE_SHIFT',
          created_at: now,
          payload: { shift_id: shiftId, closing_cash_cop: 72000 },
        },
      ],
    });
    expect(pushRes.status).toBe(200);
    expect(pushRes.body.results.every((r: { status: string }) => r.status === 'APPLIED')).toBe(true);

    // Verify ESC/POS thermal receipt builder output starts with ESC @ (0x1B 0x40) and ends with GS V 1 paper cut
    const escpos = buildEscPosReceiptBytes(
      {
        id: '1',
        order_number: 'SB-261213-0001',
        idempotency_key: 'k1',
        user_id: 'u1',
        shift_id: null,
        customer_name: 'Vecino',
        order_type: 'DINE_IN',
        payment_method: 'CASH',
        subtotal_cop: 16500,
        discount_cop: 0,
        total_cop: 16500,
        amount_paid_cop: 20000,
        change_cop: 3500,
        status: 'PREPARING',
        notes: '',
        sync_origin: 'ONLINE',
        created_at: now,
        updated_at: now,
        dian_cuds: 'ABCDEF1234567890',
        items: [
          {
            id: 'i1',
            order_id: '1',
            product_id: 'p1',
            product_name_es: 'Clásica de Barrio',
            product_name_en: 'Classic Burger',
            quantity: 1,
            unit_price_cop: 16500,
            modifiers: [],
            line_total_cop: 16500,
          },
        ],
      },
      null,
      'es'
    );
    expect(escpos[0]).toBe(0x1b);
    expect(escpos[1]).toBe(0x40);
    expect(escpos[escpos.length - 3]).toBe(0x1d);
    expect(escpos[escpos.length - 2]).toBe(0x56);
  });
});
