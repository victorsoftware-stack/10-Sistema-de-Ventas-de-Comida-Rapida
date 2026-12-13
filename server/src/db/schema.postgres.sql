-- Production-ready PostgreSQL migration schema for Sabor de Barrio POS
-- Mirrors server/src/db/schema.ts with native PostgreSQL types and constraints.

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(16) NOT NULL CHECK (role IN ('ADMIN', 'CASHIER')),
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  image_path VARCHAR(120) NOT NULL,
  badge VARCHAR(16) CHECK (badge IN ('popular', 'spicy', 'combo', 'new') OR badge IS NULL),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  version INTEGER NOT NULL DEFAULT 1,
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

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  order_number VARCHAR(32) NOT NULL UNIQUE,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  shift_id UUID REFERENCES cash_shifts(id),
  customer_name VARCHAR(80) NOT NULL DEFAULT 'Cliente Mostrador',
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
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
