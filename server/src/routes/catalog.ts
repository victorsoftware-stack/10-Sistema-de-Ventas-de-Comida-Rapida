import crypto from 'node:crypto';
import { Router } from 'express';
import {
  productCreateSchema,
  productUpdateSchema,
  type Category,
  type Product,
} from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp, requireRole } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

interface ProductRow {
  id: string;
  category_id: string;
  name_es: string;
  name_en: string;
  description_es: string;
  description_en: string;
  price_cop: number;
  image_path: string;
  badge: Product['badge'];
  available: number;
  version: number;
  updated_at: string;
}

export function mapProductRow(row: ProductRow): Product {
  return {
    id: row.id,
    category_id: row.category_id,
    name_es: row.name_es,
    name_en: row.name_en,
    description_es: row.description_es,
    description_en: row.description_en,
    price_cop: row.price_cop,
    image_path: row.image_path,
    badge: row.badge,
    available: Boolean(row.available),
    version: row.version,
    updated_at: row.updated_at,
  };
}

export function createCatalogRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config);

  router.get('/catalog', (req, res, next) => {
    try {
      const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id.trim() : '';

      const categories = db
        .prepare(`SELECT * FROM categories ORDER BY sort_order ASC`)
        .all() as unknown as Category[];

      // OWASP A03: Strictly parameterized filtering
      let productRows: ProductRow[];
      if (search && categoryId) {
        const pattern = `%${search}%`;
        productRows = db
          .prepare(
            `SELECT * FROM products
             WHERE category_id = ? AND (name_es LIKE ? OR name_en LIKE ? OR description_es LIKE ? OR description_en LIKE ?)
             ORDER BY category_id, name_es ASC`
          )
          .all(categoryId, pattern, pattern, pattern, pattern) as unknown as ProductRow[];
      } else if (search) {
        const pattern = `%${search}%`;
        productRows = db
          .prepare(
            `SELECT * FROM products
             WHERE name_es LIKE ? OR name_en LIKE ? OR description_es LIKE ? OR description_en LIKE ?
             ORDER BY category_id, name_es ASC`
          )
          .all(pattern, pattern, pattern, pattern) as unknown as ProductRow[];
      } else if (categoryId) {
        productRows = db
          .prepare(`SELECT * FROM products WHERE category_id = ? ORDER BY name_es ASC`)
          .all(categoryId) as unknown as ProductRow[];
      } else {
        productRows = db
          .prepare(`SELECT * FROM products ORDER BY category_id, name_es ASC`)
          .all() as unknown as ProductRow[];
      }

      res.json({
        categories,
        products: productRows.map(mapProductRow),
        server_time: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // OWASP A01: Only ADMIN can create products
  router.post('/products', authenticate, requireRole(db, 'ADMIN'), (req, res, next) => {
    try {
      const data = productCreateSchema.parse(req.body);
      const cat = db.prepare(`SELECT id FROM categories WHERE id = ?`).get(data.category_id);
      if (!cat) {
        res.status(400).json({ error: 'Category does not exist', code: 'INVALID_CATEGORY' });
        return;
      }

      const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO products (
          id, category_id, name_es, name_en, description_es, description_en,
          price_cop, image_path, badge, available, version, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        id,
        data.category_id,
        data.name_es,
        data.name_en,
        data.description_es,
        data.description_en,
        data.price_cop,
        data.image_path,
        data.badge,
        data.available ? 1 : 0,
        now
      );

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'PRODUCT_CREATED',
        resource: `products/${id}`,
        ipAddress: getClientIp(req),
        details: { name_es: data.name_es, price_cop: data.price_cop },
      });

      const created = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) as unknown as ProductRow;
      res.status(201).json({ product: mapProductRow(created) });
    } catch (err) {
      next(err);
    }
  });

  // OWASP A01: Only ADMIN can edit products/prices
  router.patch('/products/:id', authenticate, requireRole(db, 'ADMIN'), (req, res, next) => {
    try {
      const productId = String(req.params.id);
      const existing = db
        .prepare(`SELECT * FROM products WHERE id = ?`)
        .get(productId) as unknown as ProductRow | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Product not found', code: 'NOT_FOUND' });
        return;
      }

      const updates = productUpdateSchema.parse(req.body);
      if (updates.category_id) {
        const cat = db.prepare(`SELECT id FROM categories WHERE id = ?`).get(updates.category_id);
        if (!cat) {
          res.status(400).json({ error: 'Category does not exist', code: 'INVALID_CATEGORY' });
          return;
        }
      }

      const now = new Date().toISOString();
      const nextVersion = existing.version + 1;

      db.prepare(`
        UPDATE products
        SET category_id = ?, name_es = ?, name_en = ?, description_es = ?, description_en = ?,
            price_cop = ?, image_path = ?, badge = ?, available = ?, version = ?, updated_at = ?
        WHERE id = ?
      `).run(
        updates.category_id ?? existing.category_id,
        updates.name_es ?? existing.name_es,
        updates.name_en ?? existing.name_en,
        updates.description_es ?? existing.description_es,
        updates.description_en ?? existing.description_en,
        updates.price_cop ?? existing.price_cop,
        updates.image_path ?? existing.image_path,
        updates.badge !== undefined ? updates.badge : existing.badge,
        updates.available !== undefined ? (updates.available ? 1 : 0) : existing.available,
        nextVersion,
        now,
        productId
      );

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'PRODUCT_UPDATED',
        resource: `products/${productId}`,
        ipAddress: getClientIp(req),
        details: {
          old_price_cop: existing.price_cop,
          new_price_cop: updates.price_cop ?? existing.price_cop,
          available: updates.available ?? Boolean(existing.available),
        },
      });

      const updated = db.prepare(`SELECT * FROM products WHERE id = ?`).get(productId) as unknown as ProductRow;
      res.json({ product: mapProductRow(updated) });
    } catch (err) {
      next(err);
    }
  });

  // OWASP A01: Only ADMIN can delete products (or toggle availability if referenced by historical orders)
  router.delete('/products/:id', authenticate, requireRole(db, 'ADMIN'), (req, res, next) => {
    try {
      const productId = String(req.params.id);
      const existing = db
        .prepare(`SELECT * FROM products WHERE id = ?`)
        .get(productId) as unknown as ProductRow | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Product not found', code: 'NOT_FOUND' });
        return;
      }

      const used = db
        .prepare(`SELECT COUNT(*) AS cnt FROM order_items WHERE product_id = ?`)
        .get(productId) as { cnt: number };

      if (Number(used.cnt) > 0) {
        // Soft-disable to preserve historical financial integrity
        db.prepare(`UPDATE products SET available = 0, version = version + 1, updated_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          productId
        );
      } else {
        db.prepare(`DELETE FROM products WHERE id = ?`).run(productId);
      }

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'PRODUCT_DELETED',
        resource: `products/${productId}`,
        ipAddress: getClientIp(req),
        details: { soft_disabled: Number(used.cnt) > 0, name_es: existing.name_es },
      });

      res.json({ ok: true, soft_disabled: Number(used.cnt) > 0 });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
