import { z } from 'zod';
import { QUICK_MODIFIERS } from './types.js';

/**
 * OWASP A10 (SSRF) & A03 (XSS): Only permit local safe relative image assets under /images/
 * Rejects http://, https://, file://, javascript:, data:, .. path traversal, and internal IPs.
 */
export const SAFE_IMAGE_PATH_REGEX = /^\/images\/[a-z0-9][a-z0-9_-]{0,63}\.(svg|png|jpg|jpeg|webp)$/i;

export const safeImagePathSchema = z
  .string()
  .trim()
  .min(8)
  .max(120)
  .refine((val) => !val.includes('..') && SAFE_IMAGE_PATH_REGEX.test(val), {
    message: 'Image path must be a safe local asset under /images/ (no external URLs or path traversal).',
  });

/**
 * Strips potentially dangerous HTML/script control chars from plain text inputs
 * (defense-in-depth alongside React auto-escaping and strict CSP).
 */
export const safeText = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !/[<>]/.test(v), {
      message: 'Input cannot contain HTML angle brackets (< or >).',
    });

export const safeOptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => !/[<>]/.test(v), {
      message: 'Input cannot contain HTML angle brackets (< or >).',
    })
    .default('');

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username format'),
  password: z.string().min(6).max(128),
});

export const productCreateSchema = z.object({
  category_id: z.string().trim().min(2).max(64),
  name_es: safeText(2, 80),
  name_en: safeText(2, 80),
  description_es: safeText(4, 240),
  description_en: safeText(4, 240),
  price_cop: z.number().int().min(500).max(2_000_000),
  image_path: safeImagePathSchema,
  badge: z.enum(['popular', 'spicy', 'combo', 'new']).nullable().default(null),
  available: z.boolean().default(true),
});

export const productUpdateSchema = productCreateSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  { message: 'At least one field must be provided for update' }
);

const allowedModifierIds = new Set(QUICK_MODIFIERS.map((m) => m.id));

export const orderItemInputSchema = z.object({
  product_id: z.string().trim().min(2).max(64),
  quantity: z.number().int().min(1).max(50),
  modifier_ids: z
    .array(z.string().trim().refine((id) => allowedModifierIds.has(id), 'Invalid modifier ID'))
    .max(6)
    .default([]),
  notes: safeOptionalText(140).optional(),
});

export const createOrderSchema = z.object({
  id: z.string().uuid().optional(),
  idempotency_key: z.string().trim().min(8).max(120),
  shift_id: z.string().trim().min(2).max(80).nullable().optional(),
  customer_name: safeOptionalText(80).default('Cliente Mostrador'),
  order_type: z.enum(['DINE_IN', 'TAKEOUT', 'DELIVERY']),
  payment_method: z.enum(['CASH', 'CARD', 'TRANSFER']),
  discount_cop: z.number().int().min(0).max(500_000).default(0),
  amount_paid_cop: z.number().int().min(0).max(20_000_000),
  notes: safeOptionalText(240).default(''),
  sync_origin: z.enum(['ONLINE', 'OFFLINE']).default('ONLINE'),
  client_created_at: z.string().datetime().optional(),
  items: z.array(orderItemInputSchema).min(1).max(40),
  // Note: Even if a tampered client passes client_total_cop, the server ALWAYS ignores it and computes canonical prices from DB (OWASP A04).
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
});

export const openShiftSchema = z.object({
  id: z.string().uuid().optional(),
  opening_cash_cop: z.number().int().min(0).max(50_000_000),
});

export const closeShiftSchema = z.object({
  closing_cash_cop: z.number().int().min(0).max(100_000_000),
});

export const syncPushSchema = z.object({
  operations: z
    .array(
      z.object({
        op_id: z.string().trim().min(6).max(120),
        entity: z.enum(['ORDER', 'ORDER_STATUS', 'CASH_SHIFT']),
        payload: z.record(z.string(), z.unknown()),
        created_at: z.string().datetime(),
      })
    )
    .min(1)
    .max(100),
});
