import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import { uploadImageSchema } from '@sabor/shared';
import type { Db } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
import { createAuthMiddleware, getClientIp, requireRole } from '../security/middleware.js';
import { logAuditEvent } from '../security/audit.js';

const MAX_DECODED_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * OWASP A03 / A04 / A08: Verifies actual binary magic bytes (not just client MIME header)
 * to block polyglots, HTML/JS payloads, and SVG XSS uploads.
 */
function detectVerifiedImageExt(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export function getUploadsDir(config: ServerConfig): string {
  const baseDir =
    config.databasePath === ':memory:'
      ? path.resolve(process.cwd(), 'server/data/uploads')
      : path.join(path.dirname(config.databasePath), 'uploads');
  fs.mkdirSync(baseDir, { recursive: true });
  return baseDir;
}

export function createUploadsRouter(db: Db, config: ServerConfig): Router {
  const router = Router();
  const authenticate = createAuthMiddleware(config, db);

  router.post(
    '/product-image',
    express.json({ limit: '4mb' }),
    authenticate,
    requireRole(db, 'ADMIN'),
    (req, res, next) => {
      try {
        const { data_url } = uploadImageSchema.parse(req.body);
        const commaIdx = data_url.indexOf(',');
        const base64Part = data_url.slice(commaIdx + 1);
        const buffer = Buffer.from(base64Part, 'base64');

        if (buffer.length > MAX_DECODED_BYTES) {
          res.status(400).json({ error: 'Image exceeds 2MB maximum size', code: 'FILE_TOO_LARGE' });
          return;
        }

        const verifiedExt = detectVerifiedImageExt(buffer);
        if (!verifiedExt) {
          res.status(400).json({
            error: 'Invalid or spoofed image binary signature (PNG, JPEG, or WebP required)',
            code: 'INVALID_IMAGE_SIGNATURE',
          });
          return;
        }

        const uploadsDir = getUploadsDir(config);
        const filename = `dish-${crypto.randomUUID()}.${verifiedExt}`;
        const fullPath = path.join(uploadsDir, filename);
        fs.writeFileSync(fullPath, buffer);

        const imagePath = `/uploads/${filename}`;
        logAuditEvent(db, {
          userId: req.user!.id,
          username: req.user!.username,
          action: 'IMAGE_UPLOADED',
          resource: imagePath,
          ipAddress: getClientIp(req),
          details: { bytes: buffer.length, format: verifiedExt },
        });

        res.status(201).json({ image_path: imagePath });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
