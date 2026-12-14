-- Production-ready PostgreSQL migration schema for Sabor de Barrio POS (v2 Full Suite)
-- Includes: Users + Token Revocation, Catalog, Inventory & Recipes, CRM & Delivery,
-- Cash Shifts + Expenses, Orders + DIAN POS metadata, Business Settings & OWASP Audit Logs.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(16) NOT NULL CHECK (role IN ('ADMIN', 'CASHIER')),
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti VARCHAR(80) PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) PRIMARY KEY,
  slug VARCHAR(64) NOT NULL UNIQUE,
  name_es VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  icon VARCHAR(32) NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(64) PRIMARY KEY,
  category_id VARCHAR(64) NOT NULL REFERENCES categories(id),
  name_es VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  description_es VARCHAR(240) NOT NULL,
  description_en VARCHAR(240) NOT NULL,
  price_cop INTEGER NOT NULL CHECK (price_cop >= 500),
  image_path VARCHAR(140) NOT NULL,
  badge VARCHAR(16) CHECK (badge IN ('popular', 'spicy', 'combo', 'new') OR badge IS NULL),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ingredients (
  id VARCHAR(64) PRIMARY KEY,
  name_es VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  stock_qty NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_stock_qty NUMERIC(10, 2) NOT NULL DEFAULT 5 CHECK (min_stock_qty >= 0),
  cost_cop INTEGER NOT NULL DEFAULT 0 CHECK (cost_cop >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_recipes (
  product_id VARCHAR(64) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ingredient_id VARCHAR(64) NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
  quantity_needed NUMERIC(10, 2) NOT NULL CHECK (quantity_needed > 0),
  PRIMARY KEY (product_id, ingredient_id)
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(24) NOT NULL UNIQUE,
  address VARCHAR(160) NOT NULL DEFAULT '',
  neighborhood VARCHAR(80) NOT NULL DEFAULT '',
  delivery_fee_cop INTEGER NOT NULL DEFAULT 4000 CHECK (delivery_fee_cop >= 0),
  orders_count INTEGER NOT NULL DEFAULT 0,
  total_spent_cop INTEGER NOT NULL DEFAULT 0,
  notes VARCHAR(200) NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cash_shifts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  opening_cash_cop INTEGER NOT NULL CHECK (opening_cash_cop >= 0),
  closing_cash_cop INTEGER CHECK (closing_cash_cop IS NULL OR closing_cash_cop >= 0),
  status VARCHAR(16) NOT NULL CHECK (status IN ('OPEN', 'CLOSED')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS cash_expenses (
  id UUID PRIMARY KEY,
  shift_id UUID REFERENCES cash_shifts(id),
  user_id UUID NOT NULL REFERENCES users(id),
  category VARCHAR(24) NOT NULL CHECK (category IN ('SUPPLIES', 'DELIVERY', 'UTILITIES', 'OTHER')),
  description VARCHAR(160) NOT NULL,
  amount_cop INTEGER NOT NULL CHECK (amount_cop >= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  order_number VARCHAR(32) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  shift_id UUID REFERENCES cash_shifts(id),
  customer_id UUID REFERENCES customers(id),
  customer_name VARCHAR(80) NOT NULL DEFAULT 'Cliente Mostrador',
  customer_phone VARCHAR(28) NOT NULL DEFAULT '',
  delivery_address VARCHAR(160) NOT NULL DEFAULT '',
  delivery_neighborhood VARCHAR(80) NOT NULL DEFAULT '',
  delivery_fee_cop INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_cop >= 0),
  driver_name VARCHAR(60) NOT NULL DEFAULT '',
  delivery_status VARCHAR(24) NOT NULL DEFAULT 'NONE' CHECK (delivery_status IN ('NONE', 'PENDING_DISPATCH', 'ON_THE_WAY', 'DELIVERED')),
  source VARCHAR(16) NOT NULL DEFAULT 'POS' CHECK (source IN ('POS', 'PUBLIC_QR')),
  dian_cuds VARCHAR(96) NOT NULL DEFAULT '',
  order_type VARCHAR(16) NOT NULL CHECK (order_type IN ('DINE_IN', 'TAKEOUT', 'DELIVERY')),
  payment_method VARCHAR(16) NOT NULL CHECK (payment_method IN ('CASH', 'CARD', 'TRANSFER')),
  subtotal_cop INTEGER NOT NULL CHECK (subtotal_cop >= 0),
  discount_cop INTEGER NOT NULL DEFAULT 0 CHECK (discount_cop >= 0),
  total_cop INTEGER NOT NULL CHECK (total_cop >= 0),
  amount_paid_cop INTEGER NOT NULL CHECK (amount_paid_cop >= 0),
  change_cop INTEGER NOT NULL DEFAULT 0 CHECK (change_cop >= 0),
  status VARCHAR(16) NOT NULL CHECK (status IN ('PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  notes VARCHAR(240) NOT NULL DEFAULT '',
  sync_origin VARCHAR(16) NOT NULL CHECK (sync_origin IN ('ONLINE', 'OFFLINE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id VARCHAR(64) NOT NULL REFERENCES products(id),
  product_name_es VARCHAR(80) NOT NULL,
  product_name_en VARCHAR(80) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price_cop INTEGER NOT NULL CHECK (unit_price_cop >= 0),
  modifiers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  line_total_cop INTEGER NOT NULL CHECK (line_total_cop >= 0),
  notes VARCHAR(140) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS business_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  brand_name_es VARCHAR(60) NOT NULL,
  brand_name_en VARCHAR(60) NOT NULL,
  nit VARCHAR(32) NOT NULL,
  legal_name VARCHAR(100) NOT NULL,
  address VARCHAR(140) NOT NULL,
  whatsapp VARCHAR(32) NOT NULL,
  nequi_number VARCHAR(32) NOT NULL DEFAULT '',
  daviplata_number VARCHAR(32) NOT NULL DEFAULT '',
  dian_resolution VARCHAR(80) NOT NULL DEFAULT '',
  dian_prefix VARCHAR(12) NOT NULL DEFAULT 'SB',
  default_delivery_fee_cop INTEGER NOT NULL DEFAULT 4000,
  tax_rate_percent NUMERIC(4, 2) NOT NULL DEFAULT 8
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  username VARCHAR(40),
  action VARCHAR(64) NOT NULL,
  resource VARCHAR(120) NOT NULL,
  ip_address VARCHAR(64) NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_cash_expenses_shift ON cash_expenses(shift_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
