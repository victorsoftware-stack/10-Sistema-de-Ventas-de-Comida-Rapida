import Dexie, { type Table } from 'dexie';
import type {
  AuthUser,
  BusinessSettings,
  CashExpense,
  CashShift,
  Category,
  Customer,
  Ingredient,
  Order,
  Product,
} from '@sabor/shared';

export interface OutboxRecord {
  op_id: string;
  entity: 'ORDER' | 'ORDER_STATUS' | 'CASH_SHIFT' | 'CLOSE_SHIFT' | 'CASH_EXPENSE';
  payload: Record<string, unknown>;
  status: 'PENDING' | 'SYNCED' | 'FAILED';
  retries: number;
  last_error?: string;
  created_at: string;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export class SaborOfflineDB extends Dexie {
  categories!: Table<Category, string>;
  products!: Table<Product, string>;
  orders!: Table<Order, string>;
  cashShifts!: Table<CashShift, string>;
  expenses!: Table<CashExpense, string>;
  ingredients!: Table<Ingredient, string>;
  customers!: Table<Customer, string>;
  syncOutbox!: Table<OutboxRecord, string>;
  meta!: Table<MetaRecord, string>;

  constructor(name = 'SaborDeBarrioOfflineDB') {
    super(name);
    this.version(1).stores({
      categories: 'id, sort_order, slug',
      products: 'id, category_id, available, updated_at',
      orders: 'id, idempotency_key, status, sync_state, created_at',
      cashShifts: 'id, status, opened_at',
      syncOutbox: 'op_id, status, entity, created_at',
      meta: 'key',
    });
    this.version(2).stores({
      categories: 'id, sort_order, slug',
      products: 'id, category_id, available, updated_at',
      orders: 'id, idempotency_key, status, sync_state, created_at',
      cashShifts: 'id, status, opened_at',
      expenses: 'id, shift_id, created_at',
      ingredients: 'id, stock_qty',
      customers: 'id, phone, name',
      syncOutbox: 'op_id, status, entity, created_at',
      meta: 'key',
    });
  }
}

export const offlineDb = new SaborOfflineDB();

export async function getMeta<T>(key: string): Promise<T | null> {
  const row = await offlineDb.meta.get(key);
  return row ? (row.value as T) : null;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await offlineDb.meta.put({ key, value });
}

export async function getCachedUser(): Promise<AuthUser | null> {
  return getMeta<AuthUser>('cached_user');
}

export async function setCachedUser(user: AuthUser | null): Promise<void> {
  if (!user) {
    await offlineDb.meta.delete('cached_user');
  } else {
    await setMeta('cached_user', user);
  }
}

export async function getCachedSettings(): Promise<BusinessSettings | null> {
  return getMeta<BusinessSettings>('business_settings');
}

export async function getPendingOutboxCount(): Promise<number> {
  return offlineDb.syncOutbox.where('status').equals('PENDING').count();
}
