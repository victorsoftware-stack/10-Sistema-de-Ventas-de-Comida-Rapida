import type {
  AuditLog,
  AuthUser,
  BusinessSettings,
  CashExpense,
  CashShift,
  Category,
  Customer,
  DailyReport,
  DeliveryStatus,
  Ingredient,
  ManagedUser,
  Order,
  OrderStatus,
  Product,
  SyncPullResponse,
  SyncPushOperation,
  SyncPushResult,
} from '@sabor/shared';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class NetworkOfflineError extends Error {
  constructor(message = 'Network unavailable or simulated offline') {
    super(message);
    this.name = 'NetworkOfflineError';
  }
}

let simulatedOfflineFlag = false;

export function setSimulatedOfflineFlag(flag: boolean): void {
  simulatedOfflineFlag = flag;
}

export function isSimulatedOffline(): boolean {
  return simulatedOfflineFlag;
}

async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T> {
  if (simulatedOfflineFlag) {
    throw new NetworkOfflineError('Simulated offline mode active');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      ...init,
      credentials: 'include',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });

    const text = await res.text();
    const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};

    if (!res.ok) {
      throw new ApiError(
        (data.error as string) || `Request failed (${res.status})`,
        res.status,
        data.code as string | undefined
      );
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiError || err instanceof NetworkOfflineError) {
      throw err;
    }
    throw new NetworkOfflineError(err instanceof Error ? err.message : 'Network error');
  } finally {
    clearTimeout(timer);
  }
}

export const apiClient = {
  health: () => request<{ status: string; server_time: string }>('/api/health', { method: 'GET' }, 3000),

  // Auth & Users
  login: (username: string, password: string) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me', { method: 'GET' }),

  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),

  getUsers: () => request<{ users: ManagedUser[] }>('/api/users', { method: 'GET' }),

  createUser: (payload: Record<string, unknown>) =>
    request<{ user: ManagedUser }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id: string, payload: Record<string, unknown>) =>
    request<{ user: ManagedUser }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Catalog & Uploads
  getCatalog: () =>
    request<{ categories: Category[]; products: Product[]; server_time: string }>('/api/catalog', {
      method: 'GET',
    }),

  createProduct: (payload: Record<string, unknown>) =>
    request<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProduct: (id: string, payload: Record<string, unknown>) =>
    request<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProduct: (id: string) =>
    request<{ ok: boolean; soft_disabled: boolean }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  uploadProductImage: (data_url: string) =>
    request<{ image_path: string }>('/api/uploads/product-image', {
      method: 'POST',
      body: JSON.stringify({ data_url }),
    }),

  // Inventory
  getIngredients: () => request<{ ingredients: Ingredient[] }>('/api/ingredients', { method: 'GET' }),

  adjustIngredient: (id: string, payload: Record<string, unknown>) =>
    request<{ ingredient: Ingredient }>(`/api/ingredients/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Customers & CRM
  getCustomers: (q?: string) =>
    request<{ customers: Customer[] }>(`/api/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`, {
      method: 'GET',
    }),

  upsertCustomer: (payload: Record<string, unknown>) =>
    request<{ customer: Customer }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Orders & Delivery
  createOrder: (payload: Record<string, unknown>) =>
    request<{ order: Order; duplicate: boolean }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrderStatus: (id: string, status: OrderStatus) =>
    request<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  updateDelivery: (id: string, delivery_status: DeliveryStatus, driver_name?: string) =>
    request<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}/delivery`, {
      method: 'PATCH',
      body: JSON.stringify({ delivery_status, driver_name }),
    }),

  // Shifts, Expenses & Reports
  openShift: (opening_cash_cop: number, id?: string) =>
    request<{ shift: CashShift }>('/api/shifts/open', {
      method: 'POST',
      body: JSON.stringify({ opening_cash_cop, id }),
    }),

  closeShift: (id: string, closing_cash_cop: number) =>
    request<{ shift: CashShift }>(`/api/shifts/${encodeURIComponent(id)}/close`, {
      method: 'POST',
      body: JSON.stringify({ closing_cash_cop }),
    }),

  getExpenses: () => request<{ expenses: CashExpense[] }>('/api/expenses', { method: 'GET' }),

  createExpense: (payload: Record<string, unknown>) =>
    request<{ expense: CashExpense }>('/api/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDailyReport: (date?: string) =>
    request<{ report: DailyReport }>(`/api/reports/daily${date ? `?date=${encodeURIComponent(date)}` : ''}`, {
      method: 'GET',
    }),

  // Business Settings & Public QR Menu
  getSettings: () => request<{ settings: BusinessSettings }>('/api/settings', { method: 'GET' }),

  updateSettings: (payload: Partial<BusinessSettings>) =>
    request<{ settings: BusinessSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getPublicMenu: () =>
    request<{
      categories: Category[];
      products: Product[];
      store: {
        brand_name_es: string;
        brand_name_en: string;
        address: string;
        whatsapp: string;
        nequi_number: string;
        daviplata_number: string;
        default_delivery_fee_cop: number;
      };
    }>('/api/public/menu', { method: 'GET' }),

  createPublicOrder: (payload: Record<string, unknown>) =>
    request<{
      order: {
        id: string;
        order_number: string;
        total_cop: number;
        delivery_fee_cop: number;
        status: OrderStatus;
        created_at: string;
      };
      duplicate: boolean;
    }>('/api/public/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Sync & Audit
  syncPush: (operations: SyncPushOperation[]) =>
    request<{ server_time: string; results: SyncPushResult[] }>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ operations }),
    }),

  syncPull: (since?: string | null) =>
    request<SyncPullResponse>(`/api/sync/pull${since ? `?since=${encodeURIComponent(since)}` : ''}`, {
      method: 'GET',
    }),

  getAuditLogs: (limit = 80) =>
    request<{ logs: AuditLog[] }>(`/api/audit-logs?limit=${limit}`, { method: 'GET' }),
};
