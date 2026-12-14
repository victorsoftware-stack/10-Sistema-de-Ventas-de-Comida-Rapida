import type { DatabaseSync } from 'node:sqlite';

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function applySchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CASHIER')),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      jti TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL,
      revoked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name_es TEXT NOT NULL,
      name_en TEXT NOT NULL,
      icon TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES categories(id),
      name_es TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description_es TEXT NOT NULL,
      description_en TEXT NOT NULL,
      price_cop INTEGER NOT NULL CHECK (price_cop >= 500),
      image_path TEXT NOT NULL,
      badge TEXT CHECK (badge IN ('popular', 'spicy', 'combo', 'new') OR badge IS NULL),
      available INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id TEXT PRIMARY KEY,
      name_es TEXT NOT NULL,
      name_en TEXT NOT NULL,
      unit TEXT NOT NULL,
      stock_qty REAL NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
      min_stock_qty REAL NOT NULL DEFAULT 5 CHECK (min_stock_qty >= 0),
      cost_cop INTEGER NOT NULL DEFAULT 0 CHECK (cost_cop >= 0),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_recipes (
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      ingredient_id TEXT NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      quantity_needed REAL NOT NULL CHECK (quantity_needed > 0),
      PRIMARY KEY (product_id, ingredient_id)
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL DEFAULT '',
      delivery_fee_cop INTEGER NOT NULL DEFAULT 4000 CHECK (delivery_fee_cop >= 0),
      orders_count INTEGER NOT NULL DEFAULT 0,
      total_spent_cop INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cash_shifts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      opening_cash_cop INTEGER NOT NULL CHECK (opening_cash_cop >= 0),
      closing_cash_cop INTEGER CHECK (closing_cash_cop IS NULL OR closing_cash_cop >= 0),
      status TEXT NOT NULL CHECK (status IN ('OPEN', 'CLOSED')),
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS cash_expenses (
      id TEXT PRIMARY KEY,
      shift_id TEXT REFERENCES cash_shifts(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      category TEXT NOT NULL CHECK (category IN ('SUPPLIES', 'DELIVERY', 'UTILITIES', 'OTHER')),
      description TEXT NOT NULL,
      amount_cop INTEGER NOT NULL CHECK (amount_cop >= 500),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      idempotency_key TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL REFERENCES users(id),
      shift_id TEXT REFERENCES cash_shifts(id),
      customer_id TEXT REFERENCES customers(id),
      customer_name TEXT NOT NULL DEFAULT 'Cliente Mostrador',
      customer_phone TEXT NOT NULL DEFAULT '',
      delivery_address TEXT NOT NULL DEFAULT '',
      delivery_neighborhood TEXT NOT NULL DEFAULT '',
      delivery_fee_cop INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_cop >= 0),
      driver_name TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'NONE' CHECK (delivery_status IN ('NONE', 'PENDING_DISPATCH', 'ON_THE_WAY', 'DELIVERED')),
      source TEXT NOT NULL DEFAULT 'POS' CHECK (source IN ('POS', 'PUBLIC_QR')),
      dian_cuds TEXT NOT NULL DEFAULT '',
      order_type TEXT NOT NULL CHECK (order_type IN ('DINE_IN', 'TAKEOUT', 'DELIVERY')),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'CARD', 'TRANSFER')),
      subtotal_cop INTEGER NOT NULL CHECK (subtotal_cop >= 0),
      discount_cop INTEGER NOT NULL DEFAULT 0 CHECK (discount_cop >= 0),
      total_cop INTEGER NOT NULL CHECK (total_cop >= 0),
      amount_paid_cop INTEGER NOT NULL CHECK (amount_paid_cop >= 0),
      change_cop INTEGER NOT NULL DEFAULT 0 CHECK (change_cop >= 0),
      status TEXT NOT NULL CHECK (status IN ('PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
      notes TEXT NOT NULL DEFAULT '',
      sync_origin TEXT NOT NULL CHECK (sync_origin IN ('ONLINE', 'OFFLINE')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id),
      product_name_es TEXT NOT NULL,
      product_name_en TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity >= 1),
      unit_price_cop INTEGER NOT NULL CHECK (unit_price_cop >= 0),
      modifiers_json TEXT NOT NULL DEFAULT '[]',
      line_total_cop INTEGER NOT NULL CHECK (line_total_cop >= 0),
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      brand_name_es TEXT NOT NULL,
      brand_name_en TEXT NOT NULL,
      nit TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      address TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      nequi_number TEXT NOT NULL DEFAULT '',
      daviplata_number TEXT NOT NULL DEFAULT '',
      dian_resolution TEXT NOT NULL DEFAULT '',
      dian_prefix TEXT NOT NULL DEFAULT 'SB',
      default_delivery_fee_cop INTEGER NOT NULL DEFAULT 4000,
      tax_rate_percent REAL NOT NULL DEFAULT 8
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      username TEXT,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_products_updated ON products(updated_at);
    CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_updated ON orders(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_shift ON orders(shift_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_cash_expenses_shift ON cash_expenses(shift_id);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
  `);

  // Safe forward-compatible column upgrades for existing local SQLite databases
  ensureColumn(db, 'users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'orders', 'customer_id', 'TEXT REFERENCES customers(id)');
  ensureColumn(db, 'orders', 'customer_phone', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'delivery_address', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'delivery_neighborhood', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'delivery_fee_cop', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'orders', 'driver_name', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'orders', 'delivery_status', "TEXT NOT NULL DEFAULT 'NONE'");
  ensureColumn(db, 'orders', 'source', "TEXT NOT NULL DEFAULT 'POS'");
  ensureColumn(db, 'orders', 'dian_cuds', "TEXT NOT NULL DEFAULT ''");
}
