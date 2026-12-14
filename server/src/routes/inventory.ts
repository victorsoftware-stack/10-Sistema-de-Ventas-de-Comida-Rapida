import { Router } from 'express';
import { ingredientAdjustSchema, type Ingredient } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

export function computeStockStatusByProduct(db: Db): Map<string, 'OK' | 'LOW' | 'OUT'> {
  const rows = db
    .prepare(
      `SELECT pr.product_id, pr.quantity_needed, i.stock_qty, i.min_stock_qty
       FROM product_recipes pr
       INNER JOIN ingredients i ON i.id = pr.ingredient_id`
    )
    .all() as Array<{
    product_id: string;
    quantity_needed: number;
    stock_qty: number;
    min_stock_qty: number;
  }>;

  const map = new Map<string, 'OK' | 'LOW' | 'OUT'>();
  for (const r of rows) {
    const prev = map.get(r.product_id) ?? 'OK';
    if (r.stock_qty < r.quantity_needed) {
      map.set(r.product_id, 'OUT');
    } else if (prev !== 'OUT' && r.stock_qty <= r.min_stock_qty) {
      map.set(r.product_id, 'LOW');
    } else if (!map.has(r.product_id)) {
      map.set(r.product_id, 'OK');
    }
  }
  return map;
}

export function createInventoryRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.get('/ingredients', authenticate, (_req, res) => {
    const ingredients = db
      .prepare(`SELECT * FROM ingredients ORDER BY (stock_qty <= min_stock_qty) DESC, name_es ASC`)
      .all() as unknown as Ingredient[];
    res.json({ ingredients });
  });

  router.patch('/ingredients/:id', authenticate, (req, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM ingredients WHERE id = ?`).get(id) as unknown as
        | Ingredient
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Ingredient not found', code: 'NOT_FOUND' });
        return;
      }

      const data = ingredientAdjustSchema.parse(req.body);
      const nextStock =
        data.stock_qty !== undefined
          ? Math.max(0, Math.round(data.stock_qty * 100) / 100)
          : data.delta_qty !== undefined
          ? Math.max(0, Math.round((existing.stock_qty + data.delta_qty) * 100) / 100)
          : existing.stock_qty;

      const nextMin = data.min_stock_qty ?? existing.min_stock_qty;
      const nextCost = data.cost_cop ?? existing.cost_cop;
      const now = new Date().toISOString();

      db.prepare(`
        UPDATE ingredients SET stock_qty = ?, min_stock_qty = ?, cost_cop = ?, updated_at = ? WHERE id = ?
      `).run(nextStock, nextMin, nextCost, now, id);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'INVENTORY_ADJUSTED',
        resource: `ingredients/${id}`,
        ipAddress: getClientIp(req),
        details: { name: existing.name_es, old_stock: existing.stock_qty, new_stock: nextStock },
      });

      const updated = db.prepare(`SELECT * FROM ingredients WHERE id = ?`).get(id) as unknown as Ingredient;
      res.json({ ingredient: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
