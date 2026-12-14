import { create } from 'zustand';
import type {
  AuthUser,
  Language,
  OrderModifier,
  Product,
  ThemeMode,
} from '@sabor/shared';
import { setSimulatedOfflineFlag } from '../api/client';

export type NavTab = 'pos' | 'kitchen' | 'cash' | 'inventory' | 'flyer' | 'admin' | 'security';

export interface CartEntry {
  key: string;
  product: Product;
  quantity: number;
  modifiers: OrderModifier[];
  notes: string;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'warning' | 'error' | 'info';
  text: string;
}

interface PosState {
  theme: ThemeMode;
  lang: Language;
  user: AuthUser | null;
  activeTab: NavTab;
  cart: CartEntry[];
  isOnline: boolean;
  simulatedOffline: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncAt: string | null;
  dataRevision: number;
  toast: ToastMessage | null;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  setUser: (user: AuthUser | null) => void;
  setActiveTab: (tab: NavTab) => void;
  setOnlineState: (online: boolean) => void;
  setSimulatedOffline: (offline: boolean) => void;
  setSyncMeta: (meta: { isSyncing?: boolean; pendingSyncCount?: number; lastSyncAt?: string | null }) => void;
  bumpDataRevision: () => void;
  showToast: (type: ToastMessage['type'], text: string) => void;
  clearToast: () => void;

  addToCart: (product: Product, quantity?: number, modifiers?: OrderModifier[], notes?: string) => void;
  updateCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  clearCart: () => void;
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('sabor-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {}
  return 'light';
}

function getInitialLang(): Language {
  try {
    const saved = localStorage.getItem('sabor-lang');
    if (saved === 'en' || saved === 'es') return saved;
  } catch {}
  return 'es';
}

function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
  try {
    localStorage.setItem('sabor-theme', theme);
  } catch {}
}

function makeCartKey(productId: string, modifiers: OrderModifier[], notes: string): string {
  const modIds = modifiers
    .map((m) => m.id)
    .sort()
    .join(',');
  return `${productId}::${modIds}::${notes.trim().toLowerCase()}`;
}

export const usePosStore = create<PosState>((set, get) => ({
  theme: getInitialTheme(),
  lang: getInitialLang(),
  user: null,
  activeTab: 'pos',
  cart: [],
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulatedOffline: false,
  isSyncing: false,
  pendingSyncCount: 0,
  lastSyncAt: null,
  dataRevision: 0,
  toast: null,

  setTheme: (theme) => {
    applyThemeToDom(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDom(next);
    set({ theme: next });
  },

  setLang: (lang) => {
    try {
      localStorage.setItem('sabor-lang', lang);
    } catch {}
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
    set({ lang });
  },

  toggleLang: () => {
    const next: Language = get().lang === 'es' ? 'en' : 'es';
    get().setLang(next);
  },

  setUser: (user) => set({ user }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setOnlineState: (isOnline) => set({ isOnline }),

  setSimulatedOffline: (simulatedOffline) => {
    setSimulatedOfflineFlag(simulatedOffline);
    set({ simulatedOffline, isOnline: simulatedOffline ? false : get().isOnline });
  },

  setSyncMeta: (meta) => set((s) => ({ ...s, ...meta })),
  bumpDataRevision: () => set((s) => ({ dataRevision: s.dataRevision + 1 })),

  showToast: (type, text) => {
    const id = Date.now();
    set({ toast: { id, type, text } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 4200);
  },

  clearToast: () => set({ toast: null }),

  addToCart: (product, quantity = 1, modifiers = [], notes = '') => {
    const key = makeCartKey(product.id, modifiers, notes);
    set((state) => {
      const existing = state.cart.find((c) => c.key === key);
      if (existing) {
        return {
          cart: state.cart.map((c) => (c.key === key ? { ...c, quantity: c.quantity + quantity } : c)),
        };
      }
      return {
        cart: [...state.cart, { key, product, quantity, modifiers, notes: notes.trim() }],
      };
    });
  },

  updateCartQty: (key, delta) => {
    set((state) => ({
      cart: state.cart
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0),
    }));
  },

  removeFromCart: (key) => {
    set((state) => ({ cart: state.cart.filter((c) => c.key !== key) }));
  },

  clearCart: () => set({ cart: [] }),
}));
