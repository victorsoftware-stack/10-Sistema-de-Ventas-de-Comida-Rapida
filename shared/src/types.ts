export type UserRole = 'ADMIN' | 'CASHIER';
export type Language = 'es' | 'en';
export type ThemeMode = 'light' | 'dark';
export type OrderType = 'DINE_IN' | 'TAKEOUT' | 'DELIVERY';
export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER';
export type OrderStatus = 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';
export type DeliveryStatus = 'NONE' | 'PENDING_DISPATCH' | 'ON_THE_WAY' | 'DELIVERED';
export type OrderSource = 'POS' | 'PUBLIC_QR';
export type ProductBadge = 'popular' | 'spicy' | 'combo' | 'new' | null;
export type SyncOrigin = 'ONLINE' | 'OFFLINE';
export type SyncState = 'SYNCED' | 'PENDING' | 'FAILED';
export type ExpenseCategory = 'SUPPLIES' | 'DELIVERY' | 'UTILITIES' | 'OTHER';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  must_change_password?: boolean;
}

export interface ManagedUser extends AuthUser {
  active: boolean;
  created_at: string;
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
  stock_status?: 'OK' | 'LOW' | 'OUT';
  version: number;
  updated_at: string;
}

export interface Ingredient {
  id: string;
  name_es: string;
  name_en: string;
  unit: string;
  stock_qty: number;
  min_stock_qty: number;
  cost_cop: number;
  updated_at: string;
}

export interface ProductRecipeItem {
  product_id: string;
  ingredient_id: string;
  quantity_needed: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  neighborhood: string;
  delivery_fee_cop: number;
  orders_count: number;
  total_spent_cop: number;
  notes: string;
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
  customer_id?: string | null;
  customer_name: string;
  customer_phone?: string;
  delivery_address?: string;
  delivery_neighborhood?: string;
  delivery_fee_cop?: number;
  driver_name?: string;
  delivery_status?: DeliveryStatus;
  source?: OrderSource;
  dian_cuds?: string;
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

export interface CashExpense {
  id: string;
  shift_id: string | null;
  user_id: string;
  user_name?: string;
  category: ExpenseCategory;
  description: string;
  amount_cop: number;
  created_at: string;
}

export interface CashShift {
  id: string;
  user_id: string;
  user_name?: string;
  opening_cash_cop: number;
  closing_cash_cop: number | null;
  expected_cash_cop?: number;
  expenses_total_cop?: number;
  discrepancy_cop?: number | null;
  status: 'OPEN' | 'CLOSED';
  opened_at: string;
  closed_at: string | null;
}

export interface BusinessSettings {
  brand_name_es: string;
  brand_name_en: string;
  nit: string;
  legal_name: string;
  address: string;
  whatsapp: string;
  nequi_number: string;
  daviplata_number: string;
  dian_resolution: string;
  dian_prefix: string;
  default_delivery_fee_cop: number;
  tax_rate_percent: number;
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
  public_qr_orders: number;
  gross_sales_cop: number;
  delivery_fees_cop: number;
  expenses_cop: number;
  net_cash_flow_cop: number;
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
  entity: 'ORDER' | 'ORDER_STATUS' | 'CASH_SHIFT' | 'CLOSE_SHIFT' | 'CASH_EXPENSE';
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
  expenses: CashExpense[];
  ingredients: Ingredient[];
  customers: Customer[];
  settings: BusinessSettings;
}

export const QUICK_MODIFIERS: OrderModifier[] = [
  { id: 'mod-extra-cheese', label_es: 'Extra Queso Cheddar', label_en: 'Extra Cheddar Cheese', price_cop: 3500 },
  { id: 'mod-extra-bacon', label_es: 'Extra Tocineta Crocante', label_en: 'Extra Crispy Bacon', price_cop: 4500 },
  { id: 'mod-house-sauce', label_es: 'Salsa de la Casa Extra', label_en: 'Extra House Sauce', price_cop: 1500 },
  { id: 'mod-jalapeno', label_es: 'Jalapeños Picantes', label_en: 'Spicy Jalapenos', price_cop: 2000 },
  { id: 'mod-no-onion', label_es: 'Sin Cebolla', label_en: 'No Onion', price_cop: 0 },
  { id: 'mod-sauce-side', label_es: 'Salsas Aparte', label_en: 'Sauces on the Side', price_cop: 0 },
];
