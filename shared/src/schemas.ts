import { z } from 'zod';
import { QUICK_MODIFIERS } from './types.js';

/**
 * OWASP A10 (SSRF) & A03 (XSS):
 * - Built-in assets: /images/<safe-name>.(svg|png|jpg|jpeg|webp)
 * - Admin uploaded photos: /uploads/<safe-uuid>.(png|jpg|jpeg|webp) (never SVG in uploads to prevent stored XSS!)
 * Rejects http://, https://, file://, javascript:, data:, .. path traversal, and internal IPs.
 */
export const SAFE_IMAGE_PATH_REGEX =
  /^(?:\/images\/[a-z0-9][a-z0-9_-]{0,63}\.(?:svg|png|jpg|jpeg|webp)|\/uploads\/[a-z0-9][a-z0-9_-]{4,63}\.(?:png|jpg|jpeg|webp))$/i;

export const safeImagePathSchema = z
  .string()
  .trim()
  .min(8)
  .max(140)
  .refine((val) => !val.includes('..') && SAFE_IMAGE_PATH_REGEX.test(val), {
    message:
      'Image path must be a safe local asset under /images/ or validated /uploads/ (no external URLs or path traversal).',
  });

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

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .refine((p) => /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p), {
    message: 'Password must include uppercase, lowercase, and at least one number.',
  });

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username format'),
  password: z.string().min(6).max(128),
});

export const changePasswordSchema = z.object({
  current_password: z.string().min(6).max(128),
  new_password: strongPasswordSchema,
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid username format'),
  name: safeText(2, 80),
  role: z.enum(['ADMIN', 'CASHIER']),
  password: strongPasswordSchema,
  must_change_password: z.boolean().default(true),
});

export const updateUserSchema = z
  .object({
    name: safeText(2, 80).optional(),
    role: z.enum(['ADMIN', 'CASHIER']).optional(),
    active: z.boolean().optional(),
    password: strongPasswordSchema.optional(),
    must_change_password: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, { message: 'At least one field required' });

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

export const uploadImageSchema = z.object({
  data_url: z
    .string()
    .trim()
    .min(30)
    .max(3_200_000)
    .refine((v) => /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(v), {
      message: 'Only PNG, JPEG, or WebP base64 image uploads are permitted.',
    }),
});

export const ingredientAdjustSchema = z.object({
  stock_qty: z.number().min(0).max(100_000).optional(),
  delta_qty: z.number().min(-10_000).max(10_000).optional(),
  min_stock_qty: z.number().min(0).max(10_000).optional(),
  cost_cop: z.number().int().min(0).max(10_000_000).optional(),
});

export const customerUpsertSchema = z.object({
  name: safeText(2, 80),
  phone: z
    .string()
    .trim()
    .min(7)
    .max(24)
    .regex(/^[+\d\s()-]+$/, 'Invalid phone number'),
  address: safeOptionalText(160),
  neighborhood: safeOptionalText(80),
  delivery_fee_cop: z.number().int().min(0).max(100_000).default(4000),
  notes: safeOptionalText(200),
});

export const cashExpenseCreateSchema = z.object({
  id: z.string().uuid().optional(),
  shift_id: z.string().trim().min(2).max(80).nullable().optional(),
  category: z.enum(['SUPPLIES', 'DELIVERY', 'UTILITIES', 'OTHER']),
  description: safeText(3, 160),
  amount_cop: z.number().int().min(500).max(20_000_000),
});

export const businessSettingsUpdateSchema = z.object({
  brand_name_es: safeText(2, 60).optional(),
  brand_name_en: safeText(2, 60).optional(),
  nit: safeText(5, 32).optional(),
  legal_name: safeText(2, 100).optional(),
  address: safeText(4, 140).optional(),
  whatsapp: safeText(7, 32).optional(),
  nequi_number: safeOptionalText(32).optional(),
  daviplata_number: safeOptionalText(32).optional(),
  dian_resolution: safeOptionalText(80).optional(),
  dian_prefix: safeOptionalText(12).optional(),
  default_delivery_fee_cop: z.number().int().min(0).max(50_000).optional(),
  tax_rate_percent: z.number().min(0).max(25).optional(),
});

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
  customer_id: z.string().trim().min(2).max(80).nullable().optional(),
  customer_name: safeOptionalText(80).default('Cliente Mostrador'),
  customer_phone: safeOptionalText(28).default(''),
  delivery_address: safeOptionalText(160).default(''),
  delivery_neighborhood: safeOptionalText(80).default(''),
  delivery_fee_cop: z.number().int().min(0).max(50_000).default(0),
  driver_name: safeOptionalText(60).default(''),
  order_type: z.enum(['DINE_IN', 'TAKEOUT', 'DELIVERY']),
  payment_method: z.enum(['CASH', 'CARD', 'TRANSFER']),
  discount_cop: z.number().int().min(0).max(500_000).default(0),
  amount_paid_cop: z.number().int().min(0).max(20_000_000),
  notes: safeOptionalText(240).default(''),
  sync_origin: z.enum(['ONLINE', 'OFFLINE']).default('ONLINE'),
  client_created_at: z.string().datetime().optional(),
  items: z.array(orderItemInputSchema).min(1).max(40),
});

export const publicQrOrderSchema = z.object({
  idempotency_key: z.string().trim().min(8).max(120),
  customer_name: safeText(2, 80),
  customer_phone: safeOptionalText(28).default(''),
  delivery_address: safeOptionalText(160).default(''),
  delivery_neighborhood: safeOptionalText(80).default(''),
  order_type: z.enum(['DINE_IN', 'TAKEOUT', 'DELIVERY']),
  payment_method: z.enum(['CASH', 'CARD', 'TRANSFER']),
  notes: safeOptionalText(240).default(''),
  items: z.array(orderItemInputSchema).min(1).max(25),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
});

export const updateDeliverySchema = z.object({
  driver_name: safeOptionalText(60).optional(),
  delivery_status: z.enum(['NONE', 'PENDING_DISPATCH', 'ON_THE_WAY', 'DELIVERED']),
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
        entity: z.enum(['ORDER', 'ORDER_STATUS', 'CASH_SHIFT', 'CLOSE_SHIFT', 'CASH_EXPENSE']),
        payload: z.record(z.string(), z.unknown()),
        created_at: z.string().datetime(),
      })
    )
    .min(1)
    .max(100),
});
