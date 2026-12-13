import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CloudUpload,
  CreditCard,
  Database,
  RefreshCw,
  Smartphone,
  TrendingUp,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { formatCOP, type CashShift, type Order } from '@sabor/shared';
import { apiClient } from '../api/client';
import { offlineDb, type OutboxRecord } from '../db/offlineDb';
import { openShiftOfflineFirst } from '../sync/syncEngine';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

interface CashRegisterViewProps {
  onManualSync: () => void;
  onShiftChanged: () => void;
}

export function CashRegisterView({ onManualSync, onShiftChanged }: CashRegisterViewProps) {
  const { lang, user, isOnline, isSyncing, lastSyncAt, dataRevision, showToast } = usePosStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [outbox, setOutbox] = useState<OutboxRecord[]>([]);
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [openingCash, setOpeningCash] = useState<number>(100000);
  const [closingCash, setClosingCash] = useState<number>(0);

  useEffect(() => {
    let active = true;
    async function load() {
      const [allOrders, queue, openShift] = await Promise.all([
        offlineDb.orders.toArray(),
        offlineDb.syncOutbox.orderBy('created_at').toArray(),
        offlineDb.cashShifts.where('status').equals('OPEN').first(),
      ]);
      if (!active) return;
      setOrders(allOrders);
      setOutbox(queue);
      setActiveShift(openShift ?? null);
    }
    load();
    return () => {
      active = false;
    };
  }, [dataRevision]);

  const metrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const todays = orders.filter((o) => o.created_at.slice(0, 10) === today);
    const valid = todays.filter((o) => o.status !== 'CANCELLED');

    const gross = valid.reduce((s, o) => s + o.total_cop, 0);
    const cash = valid.filter((o) => o.payment_method === 'CASH').reduce((s, o) => s + o.total_cop, 0);
    const transfer = valid.filter((o) => o.payment_method === 'TRANSFER').reduce((s, o) => s + o.total_cop, 0);
    const card = valid.filter((o) => o.payment_method === 'CARD').reduce((s, o) => s + o.total_cop, 0);
    const offlineOrigin = valid.filter((o) => o.sync_origin === 'OFFLINE').length;

    const productTotals = new Map<string, { name_es: string; name_en: string; qty: number; rev: number }>();
    for (const o of valid) {
      for (const it of o.items) {
        const cur = productTotals.get(it.product_id) ?? {
          name_es: it.product_name_es,
          name_en: it.product_name_en,
          qty: 0,
          rev: 0,
        };
        cur.qty += it.quantity;
        cur.rev += it.line_total_cop;
        productTotals.set(it.product_id, cur);
      }
    }

    const topProducts = Array.from(productTotals.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return {
      gross,
      validCount: valid.length,
      offlineOrigin,
      cash,
      transfer,
      card,
      topProducts,
    };
  }, [orders]);

  async function handleOpenShift() {
    if (!user) return;
    try {
      const shift = await openShiftOfflineFirst(user, Math.max(0, openingCash));
      setActiveShift(shift);
      onShiftChanged();
      showToast('success', `${t(lang, 'shiftOpen')} (${formatCOP(shift.opening_cash_cop, lang)})`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error opening shift');
    }
  }

  async function handleCloseShift() {
    if (!activeShift) return;
    if (!isOnline) {
      showToast('warning', lang === 'es' ? 'Conéctate Online para cerrar caja.' : 'Go Online to close shift.');
      return;
    }
    try {
      const res = await apiClient.closeShift(activeShift.id, Math.max(0, closingCash));
      await offlineDb.cashShifts.put(res.shift);
      setActiveShift(null);
      onShiftChanged();
      showToast('success', t(lang, 'shiftClosed'));
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error closing shift');
    }
  }

  const expectedCashInDrawer = (activeShift?.opening_cash_cop ?? 0) + metrics.cash;

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <Wallet className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
            <span>{t(lang, 'cashTitle')}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {t(lang, 'cashSubtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
            {t(lang, 'lastSync')}:{' '}
            {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString(lang === 'en' ? 'en-US' : 'es-CO') : t(lang, 'never')}
          </span>
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={onManualSync}
            className="flex items-center gap-2 rounded-2xl bg-[#2A9D8F] px-4 py-2.5 text-xs font-extrabold text-white shadow hover:bg-teal-700 disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{t(lang, 'syncNowBtn')}</span>
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-3xl border-2 border-amber-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiGrossSales')}</span>
            <TrendingUp className="h-5 w-5 text-[#E63946]" />
          </div>
          <p className="font-display mt-2 text-3xl font-bold text-[#E63946] dark:text-[#FFB703]">
            {formatCOP(metrics.gross, lang, true)}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiOrdersCount')}</span>
            <Database className="h-5 w-5 text-[#2A9D8F]" />
          </div>
          <p className="font-display mt-2 text-3xl font-bold text-stone-900 dark:text-white">
            {metrics.validCount}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiOfflineOrders')}</span>
            <WifiOff className="h-5 w-5 text-[#FB8500]" />
          </div>
          <p className="font-display mt-2 text-3xl font-bold text-[#FB8500]">
            {metrics.offlineOrigin}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiPendingQueue')}</span>
            <CloudUpload className="h-5 w-5 text-[#FFB703]" />
          </div>
          <p
            data-testid="outbox-pending-count"
            className="font-display mt-2 text-3xl font-bold text-stone-900 dark:text-amber-300"
          >
            {outbox.filter((o) => o.status === 'PENDING').length}
          </p>
        </div>
      </div>

      {/* Payment Breakdown + Cash Shift */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Payment Breakdown & Top Dishes */}
        <div className="space-y-6">
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white mb-4">
              {t(lang, 'paymentBreakdown')}
            </h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl bg-emerald-50 p-3.5 dark:bg-emerald-950/30">
                <Banknote className="h-5 w-5 text-emerald-600 mb-1" />
                <p className="text-xs font-bold text-stone-600 dark:text-stone-300">{t(lang, 'payCash')}</p>
                <p className="font-display text-lg font-bold text-emerald-700 dark:text-emerald-300">
                  {formatCOP(metrics.cash, lang)}
                </p>
              </div>
              <div className="rounded-2xl bg-purple-50 p-3.5 dark:bg-purple-950/30">
                <Smartphone className="h-5 w-5 text-purple-600 mb-1" />
                <p className="text-xs font-bold text-stone-600 dark:text-stone-300">{t(lang, 'payTransfer')}</p>
                <p className="font-display text-lg font-bold text-purple-700 dark:text-purple-300">
                  {formatCOP(metrics.transfer, lang)}
                </p>
              </div>
              <div className="rounded-2xl bg-sky-50 p-3.5 dark:bg-sky-950/30">
                <CreditCard className="h-5 w-5 text-sky-600 mb-1" />
                <p className="text-xs font-bold text-stone-600 dark:text-stone-300">{t(lang, 'payCard')}</p>
                <p className="font-display text-lg font-bold text-sky-700 dark:text-sky-300">
                  {formatCOP(metrics.card, lang)}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white mb-3">
              {t(lang, 'topProductsTitle')}
            </h3>
            {metrics.topProducts.length === 0 ? (
              <p className="text-xs font-semibold text-stone-500">{t(lang, 'noOrdersYet')}</p>
            ) : (
              <div className="space-y-2">
                {metrics.topProducts.map((tp, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-2xl bg-[#FFFBF2] px-4 py-2.5 dark:bg-[#14110F]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FFB703] text-xs font-extrabold text-stone-950">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold">{lang === 'en' ? tp.name_en : tp.name_es}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-extrabold text-[#2A9D8F] mr-3">{tp.qty}x</span>
                      <span className="font-display text-sm font-bold text-[#E63946] dark:text-[#FFB703]">
                        {formatCOP(tp.rev, lang)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Cash Shift Control + Local Outbox Queue Inspector */}
        <div className="space-y-6">
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
                {t(lang, 'cashShiftBox')}
              </h3>
              <span
                className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                  activeShift
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300'
                }`}
              >
                {activeShift ? t(lang, 'shiftOpen') : t(lang, 'shiftClosed')}
              </span>
            </div>

            {activeShift ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-2xl bg-amber-50 p-3 dark:bg-[#14110F]">
                    <p className="text-xs font-bold text-stone-500">{t(lang, 'openingCash')}</p>
                    <p className="font-display text-lg font-bold">{formatCOP(activeShift.opening_cash_cop, lang)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-950/30">
                    <p className="text-xs font-bold text-stone-500">{t(lang, 'expectedCash')}</p>
                    <p className="font-display text-lg font-bold text-emerald-700 dark:text-emerald-300">
                      {formatCOP(expectedCashInDrawer, lang)}
                    </p>
                  </div>
                </div>

                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-stone-500 mb-1">{t(lang, 'closingCash')}</label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={closingCash || ''}
                      onChange={(e) => setClosingCash(Math.max(0, Number(e.target.value) || 0))}
                      placeholder={String(expectedCashInDrawer)}
                      className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseShift}
                    className="rounded-xl bg-[#E63946] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#C81D2B] cursor-pointer"
                  >
                    {t(lang, 'closeShiftBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-bold text-stone-500 mb-1">{t(lang, 'openingCash')}</label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={openingCash}
                    onChange={(e) => setOpeningCash(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleOpenShift}
                  className="rounded-xl bg-[#2A9D8F] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer"
                >
                  {t(lang, 'openShiftBtn')}
                </button>
              </div>
            )}
          </div>

          {/* IndexedDB Outbox Inspector */}
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white mb-3">
              {t(lang, 'outboxTitle')}
            </h3>
            {outbox.length === 0 ? (
              <div className="rounded-2xl bg-emerald-50/70 p-4 text-xs font-bold text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                ✅ {t(lang, 'outboxEmpty')}
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {outbox.map((rec) => (
                  <div
                    key={rec.op_id}
                    className="flex items-center justify-between rounded-2xl border border-amber-200 bg-[#FFFBF2] px-3.5 py-2.5 text-xs dark:border-stone-700 dark:bg-[#14110F]"
                  >
                    <div>
                      <p className="font-mono font-extrabold text-stone-800 dark:text-amber-100">
                        {rec.entity} · {rec.op_id.slice(0, 22)}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {new Date(rec.created_at).toLocaleTimeString()}
                        {rec.last_error ? ` · ${rec.last_error}` : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        rec.status === 'PENDING'
                          ? 'bg-amber-200 text-amber-950'
                          : rec.status === 'FAILED'
                          ? 'bg-red-200 text-red-900'
                          : 'bg-emerald-200 text-emerald-900'
                      }`}
                    >
                      {rec.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
