import { useState, type FormEvent } from 'react';
import { Flame, Globe, Lock, Moon, ShieldCheck, Sun, User, WifiOff } from 'lucide-react';
import type { AuthUser } from '@sabor/shared';
import { apiClient, ApiError, NetworkOfflineError } from '../api/client';
import { setCachedUser } from '../db/offlineDb';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

interface LoginScreenProps {
  cachedUser: AuthUser | null;
  onLoggedIn: (user: AuthUser, offlineContinue?: boolean) => void;
}

export function LoginScreen({ cachedUser, onLoggedIn }: LoginScreenProps) {
  const { lang, toggleLang, theme, toggleTheme } = usePosStore();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('BarrioAdmin2026!');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiClient.login(username.trim(), password);
      await setCachedUser(res.user);
      onLoggedIn(res.user, false);
    } catch (err) {
      if (err instanceof NetworkOfflineError) {
        setError(
          lang === 'es'
            ? 'Sin conexión al servidor. Usa la sesión offline guardada o verifica que la API esté activa.'
            : 'Server unreachable. Continue with cached offline session or check the API server.'
        );
      } else if (err instanceof ApiError) {
        setError(err.status === 429 ? err.message : t(lang, 'loginError'));
      } else {
        setError(t(lang, 'loginError'));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 bg-gradient-to-br from-[#FFFBF2] via-[#FFE8C2] to-[#FFD6A5] dark:from-[#14110F] dark:via-[#1F1713] dark:to-[#2C1810]">
      {/* Top Floating Lang & Theme */}
      <div className="fixed top-4 right-4 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleLang}
          data-testid="login-lang-toggle"
          className="flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-2 text-xs font-extrabold text-stone-800 shadow-md hover:scale-105 transition dark:bg-[#221C18] dark:text-amber-200 cursor-pointer"
        >
          <Globe className="h-4 w-4 text-[#E63946] dark:text-[#FFB703]" />
          <span>{lang === 'es' ? 'ES → EN' : 'EN → ES'}</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          data-testid="login-theme-toggle"
          className="flex items-center gap-1.5 rounded-full bg-white/90 px-3.5 py-2 text-xs font-extrabold text-stone-800 shadow-md hover:scale-105 transition dark:bg-[#221C18] dark:text-amber-200 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FFB703]" /> : <Moon className="h-4 w-4 text-[#E63946]" />}
          <span>{theme === 'dark' ? t(lang, 'dayMode') : t(lang, 'nightMode')}</span>
        </button>
      </div>

      <div className="w-full max-w-4xl grid md:grid-cols-2 overflow-hidden rounded-3xl border-2 border-amber-300/80 bg-white shadow-2xl shadow-orange-900/15 dark:border-stone-700 dark:bg-[#221C18]">
        {/* Left Appetizing Showcase */}
        <div className="relative flex flex-col justify-between p-8 bg-gradient-to-br from-[#E63946] via-[#DC2626] to-[#FB8500] text-white">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3.5 py-1 text-xs font-extrabold backdrop-blur-sm">
              <Flame className="h-4 w-4 text-[#FFB703]" />
              <span>OFFLINE-FIRST → ONLINE POS · COP</span>
            </div>
            <h1 className="font-display mt-5 text-4xl font-bold leading-tight">
              {t(lang, 'brandName')}
            </h1>
            <p className="mt-2 text-sm font-semibold text-amber-100">
              {t(lang, 'loginSubtitle')}
            </p>
          </div>

          <div className="my-6 grid grid-cols-3 gap-3">
            <img src="/images/burger.jpg" alt="Burger" className="aspect-square object-cover rounded-2xl shadow-lg rotate-[-3deg] hover:rotate-0 transition" />
            <img src="/images/hotdog.jpg" alt="Hot Dog" className="aspect-square object-cover rounded-2xl shadow-lg translate-y-2 hover:translate-y-0 transition" />
            <img src="/images/salchipapa.jpg" alt="Salchipapa" className="aspect-square object-cover rounded-2xl shadow-lg rotate-[3deg] hover:rotate-0 transition" />
          </div>

          <div className="flex items-center gap-2 rounded-2xl bg-black/20 px-3.5 py-2.5 text-xs font-bold text-amber-100">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#FFB703]" />
            <span>OWASP Top 10 · HttpOnly JWT · RBAC · IndexedDB Sync</span>
          </div>
        </div>

        {/* Right Login Form */}
        <div className="p-8 flex flex-col justify-center">
          <h2 className="font-display text-2xl font-bold text-stone-900 dark:text-amber-50">
            {t(lang, 'loginTitle')}
          </h2>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide text-stone-600 dark:text-stone-300 mb-1.5">
                {t(lang, 'usernameLabel')}
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoComplete="username"
                  data-testid="login-username"
                  className="w-full rounded-2xl border-2 border-amber-200 bg-amber-50/40 pl-10 pr-4 py-3 text-sm font-bold text-stone-900 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide text-stone-600 dark:text-stone-300 mb-1.5">
                {t(lang, 'passwordLabel')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  data-testid="login-password"
                  className="w-full rounded-2xl border-2 border-amber-200 bg-amber-50/40 pl-10 pr-4 py-3 text-sm font-bold text-stone-900 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
                />
              </div>
            </div>

            {error && (
              <div
                data-testid="login-error"
                className="rounded-2xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-800 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              data-testid="login-submit"
              className="w-full rounded-2xl bg-[#E63946] py-3.5 font-display text-lg font-bold text-white shadow-lg shadow-red-500/30 hover:bg-[#C81D2B] active:scale-[0.99] transition disabled:opacity-50 cursor-pointer"
            >
              {loading ? t(lang, 'loggingIn') : t(lang, 'loginBtn')}
            </button>
          </form>

          {/* Quick Demo Accounts */}
          <div className="mt-6 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 dark:border-stone-700 dark:bg-[#14110F]/70">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-2">
              {t(lang, 'quickAccessTitle')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setUsername('admin');
                  setPassword('BarrioAdmin2026!');
                }}
                className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-left text-xs hover:bg-amber-100/70 dark:border-stone-700 dark:bg-[#221C18] dark:hover:bg-[#2E2520] cursor-pointer"
              >
                <p className="font-extrabold text-[#E63946] dark:text-[#FFB703]">{t(lang, 'roleAdmin')}</p>
                <p className="font-mono text-[11px] text-stone-600 dark:text-stone-300">admin</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUsername('cajero');
                  setPassword('BarrioCaja2026!');
                }}
                className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-left text-xs hover:bg-amber-100/70 dark:border-stone-700 dark:bg-[#221C18] dark:hover:bg-[#2E2520] cursor-pointer"
              >
                <p className="font-extrabold text-[#2A9D8F]">{t(lang, 'roleCashier')}</p>
                <p className="font-mono text-[11px] text-stone-600 dark:text-stone-300">cajero</p>
              </button>
            </div>
          </div>

          {/* Offline Fallback Resume */}
          {cachedUser && (
            <div className="mt-4 rounded-2xl border border-orange-300 bg-orange-50/80 p-3.5 dark:border-orange-900 dark:bg-orange-950/30">
              <p className="text-xs font-semibold text-orange-900 dark:text-orange-200">
                {t(lang, 'offlineLoginHint')}
              </p>
              <button
                type="button"
                onClick={() => onLoggedIn(cachedUser, true)}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 py-2 text-xs font-extrabold text-amber-300 hover:bg-stone-800 cursor-pointer"
              >
                <WifiOff className="h-3.5 w-3.5" />
                <span>
                  {t(lang, 'continueOfflineBtn')} ({cachedUser.name})
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
