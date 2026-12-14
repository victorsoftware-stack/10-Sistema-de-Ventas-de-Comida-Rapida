import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import { businessSettingsUpdateSchema, type BusinessSettings } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp, requireRole } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

export function createSettingsAndBackupRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.get('/settings', authenticate, (_req, res) => {
    const settings = db
      .prepare(`SELECT * FROM business_settings WHERE id = 1`)
      .get() as unknown as BusinessSettings;
    res.json({ settings });
  });

  router.patch('/settings', authenticate, requireRole(db, 'ADMIN'), (req, res, next) => {
    try {
      const updates = businessSettingsUpdateSchema.parse(req.body);
      const current = db
        .prepare(`SELECT * FROM business_settings WHERE id = 1`)
        .get() as unknown as BusinessSettings;

      const merged: BusinessSettings = {
        ...current,
        ...updates,
      };

      db.prepare(`
        UPDATE business_settings
        SET brand_name_es = ?, brand_name_en = ?, nit = ?, legal_name = ?, address = ?,
            whatsapp = ?, nequi_number = ?, daviplata_number = ?, dian_resolution = ?,
            dian_prefix = ?, default_delivery_fee_cop = ?, tax_rate_percent = ?
        WHERE id = 1
      `).run(
        merged.brand_name_es,
        merged.brand_name_en,
        merged.nit,
        merged.legal_name,
        merged.address,
        merged.whatsapp,
        merged.nequi_number,
        merged.daviplata_number,
        merged.dian_resolution,
        merged.dian_prefix,
        merged.default_delivery_fee_cop,
        merged.tax_rate_percent
      );

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'SETTINGS_UPDATED',
        resource: 'PATCH /api/settings',
        ipAddress: getClientIp(req),
        details: { updated_fields: Object.keys(updates) },
      });

      res.json({ settings: merged });
    } catch (err) {
      next(err);
    }
  });

  /**
   * ADMIN-only atomic SQLite snapshot backup via VACUUM INTO.
   */
  router.get('/admin/backup/download', authenticate, requireRole(db, 'ADMIN'), (req, res, next) => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const tmpFile = path.join(os.tmpdir(), `sabor-barrio-backup-${stamp}.sqlite`);
    try {
      const safePath = tmpFile.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${safePath}'`);

      logAuditEvent(db, {
        userId: req.user!.id,
        username: req.user!.username,
        action: 'DATABASE_BACKUP_DOWNLOADED',
        resource: 'GET /api/admin/backup/download',
        ipAddress: getClientIp(req),
        details: { format: 'sqlite_vacuum_snapshot' },
      });

      const bytes = fs.readFileSync(tmpFile);
      fs.unlinkSync(tmpFile);

      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="sabor-barrio-backup-${stamp}.sqlite"`);
      res.send(bytes);
    } catch (err) {
      if (fs.existsSync(tmpFile)) {
        try {
          fs.unlinkSync(tmpFile);
        } catch {}
      }
      next(err);
    }
  });

  return router;
}
