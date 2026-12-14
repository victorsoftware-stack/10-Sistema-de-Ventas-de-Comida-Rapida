import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, X } from 'lucide-react';
import type { AuthUser } from '@sabor/shared';
import { apiClient, NetworkOfflineError } from './api/client';
import {
  getCachedUser,
  getMeta,
  getPendingOutboxCount,
  setCachedUser,
} from './db/offlineDb';
import {
  bootstrapCatalogOfflineFirst,
  checkConnectivity,
  syncWithServer,
} from './sync/syncEngine';
import { t } from './i18n/translations';
import { usePosStore } from './store/usePosStore';
import { HeaderBar } from './components/HeaderBar';
import { LoginScreen } from './components/LoginScreen';
import { PosView } from './components/PosView';
import { KitchenOrdersView } from './components/KitchenOrdersView';
import { CashRegisterView } from './components/CashRegisterView';
import { InventoryAndCrmView } from './components/InventoryAndCrmView';
import { FlyerStudioView } from './components/FlyerStudioView';
import { AdminMenuView } from './components/AdminMenuView';
import { SecurityAuditView } from './components/SecurityAuditView';
import { PublicMenuView } from './components/PublicMenuView';

export function App() {
  const isPublicMenuRoute =
    typeof window !== 'undefined' &&
    (window.location.pathname === '/menu' || window.location.hash === '#/menu');

  const {
    lang,
    user,
    setUser,
    activeTab,
    setActiveTab,
    simulatedOffline,
    setSimulatedOffline,
    setOnlineState,
    setSyncMeta,
    bumpDataRevision,
    toast,
    showToast,
  } = usePosStore();

  const [bootstrapping, setBootstrapping] = useState(!isPublicMenuRoute);
  const [cachedUser, setCachedUserState] = useState<AuthUser | null>(null);
  const [showPwdModal, setShowPwdModal] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');

  const refreshPendingCounter = useCallback(async () => {
    const [pending, lastSync] = await Promise.all([
      getPendingOutboxCount(),
      getMeta<string>('last_sync_at'),
    ]);
    setSyncMeta({ pendingSyncCount: pending, lastSyncAt: lastSync });
  }, [setSyncMeta]);

  const runSync = useCallback(
    async (notifySuccess = false) => {
      if (usePosStore.getState().simulatedOffline) {
        setOnlineState(false);
        await refreshPendingCounter();
        return;
      }

      setSyncMeta({ isSyncing: true });
      try {
        const summary = await syncWithServer();
        setOnlineState(summary.online);
        await refreshPendingCounter();
        bumpDataRevision();

        if (summary.online && (notifySuccess || summary.pushedApplied > 0)) {
          showToast(
            'success',
            summary.pushedApplied > 0
              ? `${t(usePosStore.getState().lang, 'syncSuccessNotice')} (+${summary.pushedApplied})`
              : t(usePosStore.getState().lang, 'syncSuccessNotice')
          );
        }
      } catch {
        const alive = await checkConnectivity();
        setOnlineState(alive);
        await refreshPendingCounter();
      } finally {
        setSyncMeta({ isSyncing: false });
      }
    },
    [bumpDataRevision, refreshPendingCounter, setOnlineState, setSyncMeta, showToast]
  );

  useEffect(() => {
    if (isPublicMenuRoute) return;
    let active = true;
    async function init() {
      const savedUser = await getCachedUser();
      if (active) setCachedUserState(savedUser);

      await bootstrapCatalogOfflineFirst();

      try {
        const me = await apiClient.me();
        if (!active) return;
        setUser(me.user);
        await setCachedUser(me.user);
        setOnlineState(true);
        await runSync(false);
      } catch (err) {
        if (!active) return;
        if (err instanceof NetworkOfflineError) {
          setOnlineState(false);
          if (savedUser) setUser(savedUser);
        }
      } finally {
        await refreshPendingCounter();
        if (active) {
          bumpDataRevision();
          setBootstrapping(false);
        }
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [bumpDataRevision, isPublicMenuRoute, refreshPendingCounter, runSync, setOnlineState, setUser]);

  useEffect(() => {
    if (isPublicMenuRoute || !user) return;

    const handleOnline = () => {
      if (!usePosStore.getState().simulatedOffline) runSync(true);
    };
    const handleOffline = () => setOnlineState(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const interval = window.setInterval(async () => {
      if (usePosStore.getState().simulatedOffline) return;
      const alive = await checkConnectivity();
      const wasOnline = usePosStore.getState().isOnline;
      setOnlineState(alive);
      const pending = await getPendingOutboxCount();
      setSyncMeta({ pendingSyncCount: pending });
      if (alive && (!wasOnline || pending > 0)) {
        runSync(pending > 0);
      }
    }, 12000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(interval);
    };
  }, [isPublicMenuRoute, runSync, setOnlineState, setSyncMeta, user]);

  if (isPublicMenuRoute) {
    return <PublicMenuView />;
  }

  async function handleLoggedIn(loggedUser: AuthUser, offlineContinue = false) {
    setUser(loggedUser);
    setCachedUserState(loggedUser);
    setActiveTab('pos');
    if (loggedUser.must_change_password) {
      setShowPwdModal(true);
    }
    if (offlineContinue) {
      setOnlineState(false);
      await refreshPendingCounter();
      bumpDataRevision();
    } else {
      await bootstrapCatalogOfflineFirst();
      await runSync(false);
    }
  }

  async function handleToggleSimulateOffline() {
    const nextOffline = !simulatedOffline;
    setSimulatedOffline(nextOffline);
    if (nextOffline) {
      setOnlineState(false);
      showToast('warning', t(lang, 'offlineMode'));
    } else {
      await runSync(true);
    }
  }

  async function handleLogout() {
    try {
      await apiClient.logout();
    } catch {}
    await setCachedUser(null);
    setCachedUserState(null);
    setUser(null);
    setActiveTab('pos');
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    try {
      await apiClient.changePassword(curPwd, newPwd);
      setCurPwd('');
      setNewPwd('');
      setShowPwdModal(false);
      showToast('success', lang === 'en' ? 'Password updated securely!' : '¡Contraseña actualizada con éxito!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Password change failed');
    }
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFBF2] dark:bg-[#14110F]">
        <div className="text-center space-y-3">
          <img src="/icons/logo.svg" alt="" className="mx-auto h-16 w-16 animate-bounce" />
          <p className="font-display text-2xl font-bold text-[#E63946] dark:text-[#FFB703]">
            {t(lang, 'brandName')}...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen cachedUser={cachedUser} onLoggedIn={handleLoggedIn} />;
  }

  return (
    <div className="min-h-screen bg-[#FFFBF2] text-stone-900 dark:bg-[#14110F] dark:text-amber-50">
      <HeaderBar
        onManualSync={() => runSync(true)}
        onToggleSimulateOffline={handleToggleSimulateOffline}
        onLogout={handleLogout}
        onOpenChangePassword={() => setShowPwdModal(true)}
      />

      <main className="pb-12">
        {activeTab === 'pos' && (
          <PosView
            onOrderCreated={() => {
              refreshPendingCounter();
              bumpDataRevision();
            }}
          />
        )}
        {activeTab === 'kitchen' && (
          <KitchenOrdersView
            onMutated={() => {
              refreshPendingCounter();
              bumpDataRevision();
            }}
          />
        )}
        {activeTab === 'cash' && (
          <CashRegisterView
            onManualSync={() => runSync(true)}
            onShiftChanged={() => {
              refreshPendingCounter();
              bumpDataRevision();
            }}
          />
        )}
        {activeTab === 'inventory' && (
          <InventoryAndCrmView
            onDataChanged={() => {
              runSync(false);
              bumpDataRevision();
            }}
          />
        )}
        {activeTab === 'flyer' && <FlyerStudioView />}
        {activeTab === 'admin' && user.role === 'ADMIN' && (
          <AdminMenuView
            onCatalogChanged={() => {
              bumpDataRevision();
            }}
          />
        )}
        {activeTab === 'security' && user.role === 'ADMIN' && <SecurityAuditView />}
      </main>

      {/* Change Password Modal */}
      {showPwdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleChangePassword}
            className="w-full max-w-md rounded-3xl border-2 border-amber-300 bg-[#FFFBF2] p-6 shadow-2xl space-y-4 dark:border-stone-700 dark:bg-[#221C18]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-[#E63946] dark:text-[#FFB703]" />
                <span>{lang === 'en' ? 'Change Password' : 'Cambiar Contraseña'}</span>
              </h3>
              <button type="button" onClick={() => setShowPwdModal(false)} className="rounded-full p-1 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              type="password"
              required
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
              placeholder={lang === 'en' ? 'Current password' : 'Contraseña actual'}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder={lang === 'en' ? 'New strong password (Aa1...)' : 'Nueva clave fuerte (Mayús + minús + número)'}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <button type="submit" className="w-full rounded-2xl bg-[#E63946] py-3 font-display text-base font-bold text-white hover:bg-[#C81D2B] cursor-pointer">
              {lang === 'en' ? 'Update Password' : 'Actualizar Contraseña'}
            </button>
          </form>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          data-testid="toast-notification"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border-2 px-4 py-3 text-xs font-extrabold shadow-2xl transition-all ${
            toast.type === 'success'
              ? 'border-emerald-400 bg-emerald-950 text-emerald-100'
              : toast.type === 'warning'
              ? 'border-amber-400 bg-amber-950 text-amber-100'
              : toast.type === 'error'
              ? 'border-red-400 bg-red-950 text-red-100'
              : 'border-sky-400 bg-sky-950 text-sky-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
