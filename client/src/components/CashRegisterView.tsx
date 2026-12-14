import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  Banknote,
  CloudUpload,
  CreditCard,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Trash2,
  TrendingUp,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { formatCOP, type CashExpense, type CashShift, type ExpenseCategory, type Order } from '@sabor/shared';
import { offlineDb, type OutboxRecord } from '../db/offlineDb';
import {
  closeShiftOfflineFirst,
  createExpenseOfflineFirst,
  discardOutboxOperation,
  openShiftOfflineFirst,
  retryOutboxOperation,
} from '../sync/syncEngine';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

interface CashRegisterViewProps {
  onManualSync: () => void;
  onShiftChanged: () => void;
}

export function CashRegisterView({ onManualSync, onShiftChanged }: CashRegisterViewProps) {
  const { lang, user, isOnline, isSyncing, lastSyncAt, dataRevision, showToast } = usePosStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [expenses, setExpenses] = useState<CashExpense[]>([]);
  const [outbox, setOutbox] = useState<OutboxRecord[]>([]);
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [openingCash, setOpeningCash] = useState<number>(100000);
  const [closingCash, setClosingCash] = useState<number>(0);

  // Expense form
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('SUPPLIES');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState<number>(10000);

  useEffect(() => {
    let active = true;
    async function load() {
      const [allOrders, allExpenses, queue, openShift] = await Promise.all([
        offlineDb.orders.toArray(),
        offlineDb.expenses.orderBy('created_at').reverse().toArray(),
        offlineDb.syncOutbox.orderBy('created_at').toArray(),
        offlineDb.cashShifts.where('status').equals('OPEN').first(),
      ]);
      if (!active) return;
      setOrders(allOrders);
      setExpenses(allExpenses);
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
    const todayExpenses = expenses.filter((e) => e.created_at.slice(0, 10) === today);

    const gross = valid.reduce((s, o) => s + o.total_cop, 0);
    const expensesTotal = todayExpenses.reduce((s, e) => s + e.amount_cop, 0);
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

    return {
      today,
      gross,
      expensesTotal,
      netFlow: gross - expensesTotal,
      validCount: valid.length,
      offlineOrigin,
      cash,
      transfer,
      card,
      todayExpenses,
      topProducts: Array.from(productTotals.values())
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 5),
    };
  }, [orders, expenses]);

  const expectedCashInDrawer = Math.max(0, (activeShift?.opening_cash_cop ?? 0) + metrics.cash - metrics.expensesTotal);
  const previewDiscrepancy = closingCash - expectedCashInDrawer;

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
    try {
      await closeShiftOfflineFirst(activeShift, Math.max(0, closingCash));
      setActiveShift(null);
      setClosingCash(0);
      onShiftChanged();
      showToast(
        'success',
        isOnline
          ? t(lang, 'shiftClosed')
          : lang === 'en'
          ? 'Shift closed offline and queued for sync!'
          : '¡Caja cerrada offline y encolada para sincronización!'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error closing shift');
    }
  }

  async function handleRecordExpense(e: FormEvent) {
    e.preventDefault();
    if (!user || expDesc.trim().length < 3 || expAmount < 500) return;
    try {
      await createExpenseOfflineFirst(user, activeShift?.id ?? null, expCategory, expDesc, Math.round(expAmount));
      setExpDesc('');
      setExpAmount(10000);
      onShiftChanged();
      showToast('success', lang === 'en' ? 'Cash expense recorded!' : '¡Egreso de caja registrado!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Expense failed');
    }
  }

  async function handleRetry(opId: string) {
    await retryOutboxOperation(opId);
    onShiftChanged();
    onManualSync();
  }

  async function handleDiscard(opId: string) {
    await discardOutboxOperation(opId);
    onShiftChanged();
    showToast('info', lang === 'en' ? 'Failed operation discarded.' : 'Operación fallida descartada.');
  }

  return (
    <div className="mx-auto max-w-[1550px] px-4 py-6 space-y-6">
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

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/reports/daily.csv?date=${metrics.today}`}
            download
            data-testid="export-csv-btn"
            className="flex items-center gap-1.5 rounded-2xl border-2 border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Excel / CSV</span>
            <Download className="h-3.5 w-3.5" />
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-2xl border-2 border-stone-300 bg-white px-3.5 py-2 text-xs font-extrabold text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#221C18] dark:text-stone-200 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            disabled={!isOnline || isSyncing}
            onClick={onManualSync}
            className="flex items-center gap-2 rounded-2xl bg-[#2A9D8F] px-4 py-2 text-xs font-extrabold text-white shadow hover:bg-teal-700 disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{t(lang, 'syncNowBtn')}</span>
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-3xl border-2 border-amber-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiGrossSales')}</span>
            <TrendingUp className="h-4 w-4 text-[#E63946]" />
          </div>
          <p className="font-display mt-1.5 text-2xl font-bold text-[#E63946] dark:text-[#FFB703]">
            {formatCOP(metrics.gross, lang, true)}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-stone-500">
            <span>{lang === 'en' ? 'Cash Expenses' : 'Egresos Hoy'}</span>
            <ArrowDownCircle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="font-display mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
            -{formatCOP(metrics.expensesTotal, lang)}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-900/50 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-stone-500">
            <span>{lang === 'en' ? 'Net Balance' : 'Flujo Neto'}</span>
            <Wallet className="h-4 w-4 text-[#2A9D8F]" />
          </div>
          <p className="font-display mt-1.5 text-2xl font-bold text-[#2A9D8F]">
            {formatCOP(metrics.netFlow, lang)}
          </p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiOfflineOrders')}</span>
            <WifiOff className="h-4 w-4 text-[#FB8500]" />
          </div>
          <p className="font-display mt-1.5 text-2xl font-bold text-[#FB8500]">{metrics.offlineOrigin}</p>
        </div>

        <div className="rounded-3xl border-2 border-amber-200 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase text-stone-500">
            <span>{t(lang, 'kpiPendingQueue')}</span>
            <CloudUpload className="h-4 w-4 text-[#FFB703]" />
          </div>
          <p data-testid="outbox-pending-count" className="font-display mt-1.5 text-2xl font-bold text-stone-900 dark:text-amber-300">
            {outbox.filter((o) => o.status === 'PENDING').length}
          </p>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* LEFT: Payment Breakdown + Cash Expenses */}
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

          {/* Cash Expenses (Egresos) */}
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 space-y-4 dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
              {lang === 'en' ? 'Cash Drawer Expenses (Offline-Ready)' : 'Egresos / Gastos de Caja (Offline-Ready)'}
            </h3>
            <form onSubmit={handleRecordExpense} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="sm:col-span-3 rounded-xl border border-amber-200 bg-[#FFFBF2] px-2.5 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              >
                <option value="SUPPLIES">{lang === 'en' ? 'Supplies' : 'Insumos'}</option>
                <option value="DELIVERY">{lang === 'en' ? 'Driver Pay' : 'Domiciliario'}</option>
                <option value="UTILITIES">{lang === 'en' ? 'Utilities' : 'Servicios'}</option>
                <option value="OTHER">{lang === 'en' ? 'Other' : 'Otro'}</option>
              </select>
              <input
                required
                minLength={3}
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                placeholder={lang === 'en' ? 'e.g. Ice bags, napkins...' : 'Ej. Bolsa de hielo, servilletas...'}
                data-testid="expense-desc-input"
                className="sm:col-span-4 rounded-xl border border-amber-200 bg-[#FFFBF2] px-2.5 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <input
                type="number"
                required
                min={500}
                step={500}
                value={expAmount}
                onChange={(e) => setExpAmount(Number(e.target.value) || 500)}
                data-testid="expense-amount-input"
                className="sm:col-span-3 rounded-xl border border-amber-200 bg-[#FFFBF2] px-2.5 py-2 text-right text-xs font-extrabold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <button
                type="submit"
                data-testid="expense-submit-btn"
                className="sm:col-span-2 rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
              >
                + {lang === 'en' ? 'Add' : 'Guardar'}
              </button>
            </form>

            {metrics.todayExpenses.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {metrics.todayExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between rounded-xl bg-rose-50/70 px-3 py-2 text-xs dark:bg-rose-950/20"
                  >
                    <div>
                      <span className="rounded bg-rose-200/80 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-900 mr-2">
                        {ex.category}
                      </span>
                      <span className="font-bold">{ex.description}</span>
                    </div>
                    <span className="font-display font-bold text-rose-600 dark:text-rose-300">
                      -{formatCOP(ex.amount_cop, lang)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Cash Shift Arqueo + Outbox Conflict Resolution */}
        <div className="space-y-6">
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
                {t(lang, 'cashShiftBox')} (Arqueo)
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
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-2xl bg-amber-50 p-3 dark:bg-[#14110F]">
                    <p className="font-bold text-stone-500">{t(lang, 'openingCash')}</p>
                    <p className="font-display text-base font-bold">{formatCOP(activeShift.opening_cash_cop, lang)}</p>
                  </div>
                  <div className="rounded-2xl bg-rose-50 p-3 dark:bg-rose-950/20">
                    <p className="font-bold text-stone-500">{lang === 'en' ? 'Expenses' : 'Egresos'}</p>
                    <p className="font-display text-base font-bold text-rose-600">-{formatCOP(metrics.expensesTotal, lang)}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-950/30">
                    <p className="font-bold text-stone-500">{t(lang, 'expectedCash')}</p>
                    <p className="font-display text-base font-bold text-emerald-700 dark:text-emerald-300">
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

                {closingCash > 0 && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs font-extrabold flex justify-between ${
                      previewDiscrepancy === 0
                        ? 'bg-emerald-100 text-emerald-900'
                        : previewDiscrepancy > 0
                        ? 'bg-sky-100 text-sky-900'
                        : 'bg-red-100 text-red-900'
                    }`}
                  >
                    <span>
                      {previewDiscrepancy === 0
                        ? lang === 'en'
                          ? 'Exact Match'
                          : 'Arqueo Cuadrado'
                        : previewDiscrepancy > 0
                        ? lang === 'en'
                          ? 'Surplus'
                          : 'Sobrante en Caja'
                        : lang === 'en'
                        ? 'Shortage'
                        : 'Faltante en Caja'}
                    </span>
                    <span>{formatCOP(previewDiscrepancy, lang, true)}</span>
                  </div>
                )}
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

          {/* Outbox Conflict & Sync Queue Inspector */}
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 dark:border-stone-800 dark:bg-[#221C18]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-xl font-bold text-stone-900 dark:text-white">
                {t(lang, 'outboxTitle')}
              </h3>
              <span className="text-[11px] font-bold text-stone-400">
                {t(lang, 'lastSync')}: {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString() : t(lang, 'never')}
              </span>
            </div>
            {outbox.length === 0 ? (
              <div className="rounded-2xl bg-emerald-50/70 p-4 text-xs font-bold text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                ✅ {t(lang, 'outboxEmpty')}
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {outbox.map((rec) => (
                  <div
                    key={rec.op_id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-[#FFFBF2] px-3.5 py-2.5 text-xs dark:border-stone-700 dark:bg-[#14110F]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-mono font-extrabold text-stone-800 dark:text-amber-100 truncate">
                        {rec.entity} · {rec.op_id.slice(0, 22)}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {new Date(rec.created_at).toLocaleTimeString()}
                        {rec.last_error ? ` · ${rec.last_error}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                      {rec.status === 'FAILED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRetry(rec.op_id)}
                            title={lang === 'en' ? 'Retry sync' : 'Reintentar'}
                            className="rounded-lg bg-amber-100 p-1.5 text-amber-900 hover:bg-amber-200 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDiscard(rec.op_id)}
                            title={lang === 'en' ? 'Discard' : 'Descartar'}
                            className="rounded-lg bg-red-100 p-1.5 text-red-700 hover:bg-red-200 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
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
