export type UserRole = 'ADMIN' | 'CASHIER';
export type Language = 'es' | 'en';
export type ThemeMode = 'light' | 'dark';
export type OrderType = 'DINE_IN' | 'TAKEOUT' | 'DELIVERY';
export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER';
export type OrderStatus = 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
export type ProductBadge = 'popular' | 'spicy' | 'combo' | 'new' | null;
export type SyncOrigin = 'ONLINE' | 'OFFLINE';
export type SyncState = 'SYNCED' | 'PENDING' | 'FAILED';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface Category {
  id: string;
  slug: string;
  name_es: string;
  name_en: string;
  icon: string;
  sort_order: number;
}

export interface Product {
  id: string;
  category_id: string;
  name_es: string;
  name_en: string;
  description_es: string;
  description_en: string;
  price_cop: number;
  image_path: string;
  badge: ProductBadge;
  available: boolean;
  version: number;
  updated_at: string;
}

export interface OrderModifier {
  id: string;
  label_es: string;
  label_en: string;
  price_cop: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name_es: string;
  product_name_en: string;
  quantity: number;
  unit_price_cop: number;
  modifiers: OrderModifier[];
  line_total_cop: number;
  notes?: string;
}

export interface Order {
  id: string;
  order_number: string;
  idempotency_key: string;
  user_id: string;
  cashier_name?: string;
  shift_id: string | null;
  customer_name: string;
  order_type: OrderType;
  payment_method: PaymentMethod;
  subtotal_cop: number;
  discount_cop: number;
  total_cop: number;
  amount_paid_cop: number;
  change_cop: number;
  status: OrderStatus;
  notes: string;
  sync_origin: SyncOrigin;
  sync_state?: SyncState;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
}

export interface CashShift {
  id: string;
  user_id: string;
  user_name?: string;
  opening_cash_cop: number;
  closing_cash_cop: number | null;
  expected_cash_cop?: number;
  status: 'OPEN' | 'CLOSED';
  opened_at: string;
  closed_at: string | null;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  username: string | null;
  action: string;
  resource: string;
  ip_address: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DailyReport {
  date: string;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  offline_origin_orders: number;
  gross_sales_cop: number;
  by_payment: {
    CASH: number;
    CARD: number;
    TRANSFER: number;
  };
  top_products: Array<{
    product_id: string;
    name_es: string;
    name_en: string;
    quantity: number;
    revenue_cop: number;
  }>;
}

export interface SyncPushOperation {
  op_id: string;
  entity: 'ORDER' | 'ORDER_STATUS' | 'CASH_SHIFT';
  payload: Record<string, unknown>;
  created_at: string;
}

export interface SyncPushResult {
  op_id: string;
  status: 'APPLIED' | 'DUPLICATE' | 'REJECTED';
  error?: string;
  server_order?: Order;
}

export interface SyncPullResponse {
  server_time: string;
  categories: Category[];
  products: Product[];
  orders: Order[];
  active_shift: CashShift | null;
}

export const QUICK_MODIFIERS: OrderModifier[] = [
  { id: 'mod-extra-cheese', label_es: 'Extra Queso Cheddar', label_en: 'Extra Cheddar Cheese', price_cop: 3500 },
  { id: 'mod-extra-bacon', label_es: 'Extra Tocineta Crocante', label_en: 'Extra Crispy Bacon', price_cop: 4500 },
  { id: 'mod-house-sauce', label_es: 'Salsa de la Casa Extra', label_en: 'Extra House Sauce', price_cop: 1500 },
  { id: 'mod-jalapeno', label_es: 'Jalapeños Picantes', label_en: 'Spicy Jalapenos', price_cop: 2000 },
  { id: 'mod-no-onion', label_es: 'Sin Cebolla', label_en: 'No Onion', price_cop: 0 },
  { id: 'mod-sauce-side', label_es: 'Salsas Aparte', label_en: 'Sauces on the Side', price_cop: 0 },
];
