import { useEffect, useState } from 'react';
import { Check, ChefHat, Clock, Receipt, Wifi, WifiOff, XCircle } from 'lucide-react';
import { formatCOP, type Order, type OrderStatus } from '@sabor/shared';
import { offlineDb } from '../db/offlineDb';
import { updateOrderStatusOfflineFirst } from '../sync/syncEngine';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';
import { ReceiptModal } from './ReceiptModal';

interface KitchenOrdersViewProps {
  onMutated: () => void;
}

export function KitchenOrdersView({ onMutated }: KitchenOrdersViewProps) {
  const { lang, user, dataRevision, showToast } = usePosStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const list = await offlineDb.orders.orderBy('created_at').reverse().toArray();
      if (active) setOrders(list);
    }
    load();
    return () => {
      active = false;
    };
  }, [dataRevision]);

  const visibleOrders = orders.filter((o) => filter === 'ALL' || o.status === filter);

  async function handleStatus(order: Order, nextStatus: OrderStatus) {
    try {
      await updateOrderStatusOfflineFirst(order.id, nextStatus);
      onMutated();
      showToast('success', `${order.order_number} → ${nextStatus}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Status update failed');
    }
  }

  const statusMeta: Record<OrderStatus, { label: string; color: string }> = {
    PREPARING: {
      label: t(lang, 'statusPreparing'),
      color: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    },
    READY: {
      label: t(lang, 'statusReady'),
      color: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    },
    COMPLETED: {
      label: t(lang, 'statusCompleted'),
      color: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    },
    CANCELLED: {
      label: t(lang, 'statusCancelled'),
      color: 'bg-red-100 text-red-900 border-red-300 dark:bg-red-950/60 dark:text-red-200 dark:border-red-800',
    },
  };

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <ChefHat className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
            <span>{t(lang, 'kitchenTitle')}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {t(lang, 'kitchenSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['ALL', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`rounded-full px-4 py-2 text-xs font-extrabold transition cursor-pointer ${
                filter === st
                  ? 'bg-[#E63946] text-white shadow'
                  : 'bg-white border border-amber-200 text-stone-700 hover:bg-amber-50 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
              }`}
            >
              {st === 'ALL' ? t(lang, 'filterAll') : statusMeta[st].label} (
              {st === 'ALL' ? orders.length : orders.filter((o) => o.status === st).length})
            </button>
          ))}
        </div>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-amber-300 bg-white/80 py-16 text-center dark:border-stone-700 dark:bg-[#221C18]">
          <p className="text-4xl">🍳</p>
          <p className="font-display mt-3 text-xl font-bold text-stone-700 dark:text-stone-200">
            {t(lang, 'noOrdersYet')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleOrders.map((order) => (
            <article
              key={order.id}
              data-testid={`kitchen-order-${order.id}`}
              className="flex flex-col justify-between rounded-3xl border-2 border-amber-200/80 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-[#221C18]"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-extrabold text-[#E63946] dark:text-[#FFB703]">
                      {order.order_number}
                    </p>
                    <p className="font-display text-lg font-bold text-stone-900 dark:text-white">
                      {order.customer_name}
                    </p>
                    <p className="flex items-center gap-1 text-xs font-semibold text-stone-500 dark:text-stone-400">
                      <Clock className="h-3 w-3" />
                      {new Date(order.created_at).toLocaleTimeString(lang === 'en' ? 'en-US' : 'es-CO', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      <span>· {order.order_type}</span>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <span className={`rounded-full border px-3 py-0.5 text-xs font-extrabold ${statusMeta[order.status].color}`}>
                      {statusMeta[order.status].label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        order.sync_state === 'PENDING'
                          ? 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200'
                          : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                      }`}
                    >
                      {order.sync_state === 'PENDING' ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
                      {order.sync_state === 'PENDING' ? t(lang, 'syncPendingBadge') : t(lang, 'syncSyncedBadge')}
                      {order.sync_origin === 'OFFLINE' ? ` · ${t(lang, 'originOffline')}` : ''}
                    </span>
                  </div>
                </div>

                {/* Items */}
                <ul className="mt-4 space-y-2 border-t border-dashed border-amber-200 pt-3 dark:border-stone-700">
                  {order.items.map((item) => (
                    <li key={item.id} className="text-xs">
                      <div className="flex justify-between font-bold text-stone-800 dark:text-stone-100">
                        <span>
                          <span className="inline-block rounded-md bg-amber-100 px-1.5 py-0.5 text-[#E63946] dark:bg-stone-800 dark:text-[#FFB703] mr-1.5">
                            {item.quantity}x
                          </span>
                          {lang === 'en' ? item.product_name_en : item.product_name_es}
                        </span>
                        <span>{formatCOP(item.line_total_cop, lang)}</span>
                      </div>
                      {item.modifiers.length > 0 && (
                        <p className="pl-7 text-[11px] font-semibold text-[#2A9D8F]">
                          + {item.modifiers.map((m) => (lang === 'en' ? m.label_en : m.label_es)).join(', ')}
                        </p>
                      )}
                      {item.notes && (
                        <p className="pl-7 text-[11px] italic text-amber-700 dark:text-amber-300">
                          “{item.notes}”
                        </p>
                      )}
                    </li>
                  ))}
                </ul>

                {order.notes && (
                  <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-[#14110F] dark:text-amber-200">
                    📝 {order.notes}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-amber-200/80 dark:border-stone-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase text-stone-500">{order.payment_method}</span>
                  <span className="font-display text-lg font-bold text-[#E63946] dark:text-[#FFB703]">
                    {formatCOP(order.total_cop, lang, true)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {order.status === 'PREPARING' && (
                    <button
                      type="button"
                      onClick={() => handleStatus(order, 'READY')}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#FFB703] py-2 text-xs font-extrabold text-stone-950 hover:bg-amber-400 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t(lang, 'markReady')}
                    </button>
                  )}
                  {(order.status === 'PREPARING' || order.status === 'READY') && (
                    <button
                      type="button"
                      onClick={() => handleStatus(order, 'COMPLETED')}
                      className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#2A9D8F] py-2 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t(lang, 'markCompleted')}
                    </button>
                  )}
                  {order.status !== 'CANCELLED' && (user?.role === 'ADMIN' || order.status !== 'COMPLETED') && (
                    <button
                      type="button"
                      onClick={() => handleStatus(order, 'CANCELLED')}
                      className="rounded-xl border border-red-300 px-3 py-2 text-xs font-extrabold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-300 cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(order)}
                    title={t(lang, 'viewReceipt')}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-extrabold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-200 cursor-pointer"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedOrder && <ReceiptModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />}
    </div>
  );
}
