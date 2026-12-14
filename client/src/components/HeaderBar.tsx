import {
  Boxes,
  ChefHat,
  Globe,
  KeyRound,
  LogOut,
  Megaphone,
  Moon,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Store,
  Sun,
  UtensilsCrossed,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { t } from '../i18n/translations';
import { usePosStore, type NavTab } from '../store/usePosStore';

interface HeaderBarProps {
  onManualSync: () => void;
  onToggleSimulateOffline: () => void;
  onLogout: () => void;
  onOpenChangePassword: () => void;
}

export function HeaderBar({
  onManualSync,
  onToggleSimulateOffline,
  onLogout,
  onOpenChangePassword,
}: HeaderBarProps) {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    user,
    activeTab,
    setActiveTab,
    isOnline,
    simulatedOffline,
    isSyncing,
    pendingSyncCount,
  } = usePosStore();

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Store; adminOnly?: boolean }> = [
    { id: 'pos', label: t(lang, 'navPos'), icon: Store },
    { id: 'kitchen', label: lang === 'en' ? 'Kitchen & Delivery' : 'Cocina y Domicilios', icon: ChefHat },
    { id: 'cash', label: t(lang, 'navCash'), icon: Wallet },
    { id: 'inventory', label: lang === 'en' ? 'Stock & CRM' : 'Inventario y Clientes', icon: Boxes },
    { id: 'flyer', label: lang === 'en' ? 'Flyer & QR' : 'Post / Flyer y QR', icon: Megaphone },
    { id: 'admin', label: lang === 'en' ? 'Admin' : 'Admin', icon: UtensilsCrossed, adminOnly: true },
    { id: 'security', label: t(lang, 'navSecurity'), icon: ShieldCheck, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user?.role === 'ADMIN');

  return (
    <header className="sticky top-0 z-30 border-b border-amber-200/80 bg-[#FFFBF2]/95 backdrop-blur-md dark:border-stone-800 dark:bg-[#14110F]/95">
      <div className="mx-auto flex max-w-[1650px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <img
            src="/icons/logo.svg"
            alt={t(lang, 'brandName')}
            className="h-9 w-9 rounded-xl shadow-md shadow-red-500/20"
          />
          <div>
            <h1 className="font-display text-lg leading-tight font-bold text-[#E63946] dark:text-[#FFB703]">
              {t(lang, 'brandName')}
            </h1>
            <a
              href="/menu"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2A9D8F] hover:underline"
            >
              <QrCode className="h-3 w-3" />
              <span>{lang === 'en' ? 'Open Public QR Menu' : 'Ver Menú QR Público'}</span>
            </a>
          </div>
        </div>

        {/* Navigation Pills */}
        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                data-testid={`nav-${item.id}`}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#E63946] text-white shadow-md shadow-red-500/30 scale-[1.02]'
                    : 'bg-amber-100/70 text-stone-700 hover:bg-amber-200/80 dark:bg-[#221C18] dark:text-stone-200 dark:hover:bg-[#2E2520]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.id === 'cash' && pendingSyncCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#FFB703] px-1.5 py-0.2 text-[10px] font-extrabold text-stone-950">
                    {pendingSyncCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            data-testid="connectivity-badge"
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold border ${
              isSyncing
                ? 'border-amber-400 bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                : isOnline
                ? 'border-emerald-400/70 bg-emerald-100/90 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-red-400 bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-300'
            }`}
          >
            {isSyncing ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : isOnline ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            <span>
              {isSyncing
                ? t(lang, 'syncingNow')
                : isOnline
                ? t(lang, 'onlineSynced')
                : t(lang, 'offlineMode')}
              {pendingSyncCount > 0 ? ` (${pendingSyncCount} ${t(lang, 'pendingOps')})` : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleSimulateOffline}
            data-testid="toggle-offline-btn"
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer border ${
              simulatedOffline
                ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#221C18] dark:text-stone-200 dark:hover:bg-[#2E2520]'
            }`}
          >
            {simulatedOffline ? t(lang, 'backOnline') : t(lang, 'simulateOffline')}
          </button>

          <button
            type="button"
            onClick={onManualSync}
            disabled={isSyncing || simulatedOffline}
            data-testid="manual-sync-btn"
            title={t(lang, 'syncNowBtn')}
            className="flex items-center rounded-full border border-amber-300 bg-amber-50 p-1.5 text-amber-900 hover:bg-amber-100 disabled:opacity-45 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={toggleLang}
            data-testid="lang-toggle-btn"
            className="flex items-center gap-1 rounded-full border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-stone-800 hover:bg-amber-50 dark:border-stone-700 dark:bg-[#221C18] dark:text-amber-200 cursor-pointer"
          >
            <Globe className="h-3 w-3 text-[#E63946] dark:text-[#FFB703]" />
            <span>{lang.toUpperCase()}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            data-testid="theme-toggle-btn"
            title={theme === 'dark' ? t(lang, 'dayMode') : t(lang, 'nightMode')}
            className="flex items-center rounded-full border border-stone-300 bg-white p-1.5 text-stone-800 hover:bg-amber-50 dark:border-stone-700 dark:bg-[#221C18] dark:text-amber-200 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-[#FFB703]" /> : <Moon className="h-3.5 w-3.5 text-[#E63946]" />}
          </button>

          {user && (
            <div className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-white pl-2.5 pr-1 py-0.5 dark:border-stone-700 dark:bg-[#221C18]">
              <div className="text-right leading-tight">
                <p className="text-[11px] font-extrabold text-stone-800 dark:text-stone-100">{user.name}</p>
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#E63946] dark:text-[#FFB703]">
                  {user.role === 'ADMIN' ? t(lang, 'roleAdmin') : t(lang, 'roleCashier')}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenChangePassword}
                title={lang === 'en' ? 'Change password' : 'Cambiar contraseña'}
                className="rounded-full bg-amber-50 p-1.5 text-amber-800 hover:bg-amber-100 dark:bg-stone-800 dark:text-amber-300 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                data-testid="logout-btn"
                title={t(lang, 'logoutBtn')}
                className="rounded-full bg-red-50 p-1.5 text-[#E63946] hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
