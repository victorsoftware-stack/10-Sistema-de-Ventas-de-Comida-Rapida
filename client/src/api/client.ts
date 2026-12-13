import type {
  AuditLog,
  AuthUser,
  CashShift,
  Category,
  DailyReport,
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

async function request<T>(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<T> {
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

  login: (username: string, password: string) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me', { method: 'GET' }),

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

  getDailyReport: (date?: string) =>
    request<{ report: DailyReport }>(`/api/reports/daily${date ? `?date=${encodeURIComponent(date)}` : ''}`, {
      method: 'GET',
    }),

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
