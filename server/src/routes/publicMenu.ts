import { Router } from 'express';
import {
  publicQrOrderSchema,
  type AuthUser,
  type BusinessSettings,
  type Category,
} from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createPublicOrderRateLimiter, getClientIp } from '../security/middleware.js';
import { createOrderCanonical } from '../services/orderService.js';
import { computeStockStatusByProduct } from './inventory.js';
import { mapProductRow } from './catalog.js';

export function createPublicMenuRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const publicOrderLimiter = createPublicOrderRateLimiter(config);

  /**
   * Public Menu API for QR Code self-ordering (no login required, exposes only public storefront fields).
   */
  router.get('/menu', (_req, res) => {
    const categories = db
      .prepare(`SELECT * FROM categories ORDER BY sort_order ASC`)
      .all() as unknown as Category[];
    const productRows = db
      .prepare(`SELECT * FROM products WHERE available = 1 ORDER BY category_id, name_es ASC`)
      .all();
    const stockMap = computeStockStatusByProduct(db);
    const settings = db.prepare(`SELECT * FROM business_settings WHERE id = 1`).get() as unknown as BusinessSettings;

    res.json({
      categories,
      products: (productRows as never[]).map((row) => {
        const mapped = mapProductRow(row);
        return { ...mapped, stock_status: stockMap.get(mapped.id) ?? 'OK' };
      }),
      store: {
        brand_name_es: settings.brand_name_es,
        brand_name_en: settings.brand_name_en,
        address: settings.address,
        whatsapp: settings.whatsapp,
        nequi_number: settings.nequi_number,
        daviplata_number: settings.daviplata_number,
        default_delivery_fee_cop: settings.default_delivery_fee_cop,
      },
    });
  });

  /**
   * Public Self-Order Submission (rate-limited, canonical server pricing, zero discount allowed).
   */
  router.post('/orders', publicOrderLimiter, (req, res, next) => {
    try {
      const data = publicQrOrderSchema.parse(req.body);
      const settings = db.prepare(`SELECT default_delivery_fee_cop FROM business_settings WHERE id = 1`).get() as
        | { default_delivery_fee_cop: number }
        | undefined;

      // Attribute QR self-orders to the default cashier system account so kitchen board shows them seamlessly
      const cashierRow = db
        .prepare(`SELECT id, username, name, role FROM users WHERE active = 1 ORDER BY role DESC LIMIT 1`)
        .get() as AuthUser | undefined;

      if (!cashierRow) {
        res.status(503).json({ error: 'Store is currently offline', code: 'NO_ACTIVE_OPERATOR' });
        return;
      }

      const deliveryFeeCop = data.order_type === 'DELIVERY' ? (settings?.default_delivery_fee_cop ?? 4000) : 0;

      const { order, duplicate } = createOrderCanonical(
        db,
        cashierRow,
        {
          idempotency_key: data.idempotency_key,
          customer_name: data.customer_name,
          customer_phone: data.customer_phone,
          delivery_address: data.delivery_address,
          delivery_neighborhood: data.delivery_neighborhood,
          delivery_fee_cop: deliveryFeeCop,
          driver_name: '',
          order_type: data.order_type,
          payment_method: data.payment_method,
          discount_cop: 0,
          amount_paid_cop: 0,
          notes: data.notes,
          sync_origin: 'ONLINE',
          items: data.items,
        },
        getClientIp(req),
        'PUBLIC_QR'
      );

      res.status(duplicate ? 200 : 201).json({
        order: {
          id: order.id,
          order_number: order.order_number,
          total_cop: order.total_cop,
          delivery_fee_cop: order.delivery_fee_cop,
          status: order.status,
          order_type: order.order_type,
          payment_method: order.payment_method,
          created_at: order.created_at,
        },
        duplicate,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
