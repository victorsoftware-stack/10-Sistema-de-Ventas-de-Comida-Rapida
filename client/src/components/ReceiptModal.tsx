import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Download, Printer, Wifi, WifiOff, X } from 'lucide-react';
import { formatCOP, type BusinessSettings, type Order } from '@sabor/shared';
import { getCachedSettings } from '../db/offlineDb';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';
import { buildEscPosReceiptBytes, printEscPosViaWebSerial } from '../utils/escpos';

interface ReceiptModalProps {
  order: Order;
  onClose: () => void;
}

export function ReceiptModal({ order, onClose }: ReceiptModalProps) {
  const { lang, showToast } = usePosStore();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);

  useEffect(() => {
    getCachedSettings().then(setSettings);
  }, []);

  const orderTypeLabel =
    order.order_type === 'DINE_IN'
      ? t(lang, 'orderTypeDineIn')
      : order.order_type === 'TAKEOUT'
      ? t(lang, 'orderTypeTakeout')
      : t(lang, 'orderTypeDelivery');

  const paymentLabel =
    order.payment_method === 'CASH'
      ? t(lang, 'payCash')
      : order.payment_method === 'CARD'
      ? t(lang, 'payCard')
      : t(lang, 'payTransfer');

  const isPending = order.sync_state === 'PENDING';

  async function handleEscPosPrint() {
    const bytes = buildEscPosReceiptBytes(order, settings, lang, 32);
    try {
      const sent = await printEscPosViaWebSerial(bytes);
      if (sent) {
        showToast('success', lang === 'en' ? 'Sent to ESC/POS thermal printer!' : '¡Enviado a impresora térmica ESC/POS!');
        return;
      }
    } catch {
      // User cancelled port picker or serial error -> offer .bin download fallback
    }
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ticket-${order.order_number}.escpos.bin`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      'info',
      lang === 'en'
        ? 'Downloaded ESC/POS raw ticket (.bin) for 58mm/80mm printer.'
        : 'Ticket ESC/POS (.bin) descargado listo para impresora térmica 58mm/80mm.'
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden rounded-3xl border-2 border-amber-300 bg-[#FFFBF2] shadow-2xl dark:border-stone-700 dark:bg-[#221C18]">
        {/* Top Banner */}
        <div className="flex items-center justify-between bg-[#2A9D8F] px-5 py-3.5 text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-6 w-6" />
            <h3 className="font-display text-xl font-bold">{t(lang, 'receiptTitle')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/20 p-1.5 hover:bg-white/30 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Ticket Content */}
        <div id="printable-receipt" className="overflow-y-auto p-5 text-stone-900 dark:text-stone-100">
          <div className="text-center border-b-2 border-dashed border-stone-300 pb-3.5 dark:border-stone-600">
            <h4 className="font-display text-2xl font-bold text-[#E63946] dark:text-[#FFB703]">
              🍔 {(lang === 'en' ? settings?.brand_name_en : settings?.brand_name_es) || t(lang, 'brandName')}
            </h4>
            {settings?.legal_name && (
              <p className="text-[11px] font-bold text-stone-600 dark:text-stone-300">{settings.legal_name}</p>
            )}
            {settings?.nit && (
              <p className="font-mono text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                NIT: {settings.nit}
              </p>
            )}
            <p className="mt-1.5 font-mono text-sm font-extrabold">
              {t(lang, 'receiptOrderNo')} {order.order_number}
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              {new Date(order.created_at).toLocaleString(lang === 'en' ? 'en-US' : 'es-CO')}
            </p>

            <div
              data-testid="receipt-sync-stamp"
              className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-extrabold ${
                isPending
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
              }`}
            >
              {isPending ? <WifiOff className="h-3 w-3" /> : <Wifi className="h-3 w-3" />}
              <span>{isPending ? t(lang, 'receiptOfflineStamp') : t(lang, 'receiptOnlineStamp')}</span>
            </div>
          </div>

          {/* Metadata */}
          <div className="mt-3 grid grid-cols-2 gap-1 text-xs font-semibold border-b border-dashed border-stone-300 pb-3 dark:border-stone-600">
            <span className="text-stone-500 dark:text-stone-400">{t(lang, 'receiptCustomer')}:</span>
            <span className="text-right font-bold">{order.customer_name}</span>
            {order.customer_phone && (
              <>
                <span className="text-stone-500 dark:text-stone-400">Tel / WhatsApp:</span>
                <span className="text-right font-bold">{order.customer_phone}</span>
              </>
            )}
            {order.delivery_address && (
              <>
                <span className="text-stone-500 dark:text-stone-400">Dirección:</span>
                <span className="text-right font-bold">
                  {order.delivery_address} {order.delivery_neighborhood ? `(${order.delivery_neighborhood})` : ''}
                </span>
              </>
            )}
            <span className="text-stone-500 dark:text-stone-400">{t(lang, 'receiptType')}:</span>
            <span className="text-right font-bold">{orderTypeLabel}</span>
            <span className="text-stone-500 dark:text-stone-400">{t(lang, 'receiptPayment')}:</span>
            <span className="text-right font-bold">{paymentLabel}</span>
            {order.cashier_name && (
              <>
                <span className="text-stone-500 dark:text-stone-400">{t(lang, 'receiptCashier')}:</span>
                <span className="text-right font-bold">{order.cashier_name}</span>
              </>
            )}
          </div>

          {/* Line Items */}
          <div className="mt-3 space-y-2 border-b-2 border-dashed border-stone-300 pb-3 dark:border-stone-600">
            {order.items.map((item) => (
              <div key={item.id} className="text-xs">
                <div className="flex justify-between font-bold">
                  <span>
                    {item.quantity}x {lang === 'en' ? item.product_name_en : item.product_name_es}
                  </span>
                  <span>{formatCOP(item.line_total_cop, lang)}</span>
                </div>
                {item.modifiers.length > 0 && (
                  <p className="pl-4 text-[11px] text-stone-500 dark:text-stone-400">
                    + {item.modifiers.map((m) => (lang === 'en' ? m.label_en : m.label_es)).join(', ')}
                  </p>
                )}
                {item.notes && (
                  <p className="pl-4 text-[11px] italic text-amber-700 dark:text-amber-300">“{item.notes}”</p>
                )}
              </div>
            ))}
          </div>

          {/* Totals */}
          <div className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between text-xs font-semibold text-stone-600 dark:text-stone-300">
              <span>{t(lang, 'subtotal')}</span>
              <span>{formatCOP(order.subtotal_cop, lang)}</span>
            </div>
            {order.discount_cop > 0 && (
              <div className="flex justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span>{t(lang, 'discount')}</span>
                <span>-{formatCOP(order.discount_cop, lang)}</span>
              </div>
            )}
            {order.delivery_fee_cop && order.delivery_fee_cop > 0 ? (
              <div className="flex justify-between text-xs font-semibold text-stone-600 dark:text-stone-300">
                <span>{lang === 'en' ? 'Delivery Fee' : 'Domicilio'}</span>
                <span>+{formatCOP(order.delivery_fee_cop, lang)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-display text-xl font-bold pt-1 text-[#E63946] dark:text-[#FFB703]">
              <span>TOTAL</span>
              <span>{formatCOP(order.total_cop, lang, true)}</span>
            </div>
            {order.payment_method === 'CASH' && (
              <>
                <div className="flex justify-between text-xs font-semibold">
                  <span>{t(lang, 'receiptPaid')}</span>
                  <span>{formatCOP(order.amount_paid_cop, lang)}</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-[#2A9D8F]">
                  <span>{t(lang, 'receiptChange')}</span>
                  <span>{formatCOP(order.change_cop, lang)}</span>
                </div>
              </>
            )}
          </div>

          {/* DIAN Electronic POS Preview Metadata */}
          {(settings?.dian_resolution || order.dian_cuds) && (
            <div className="mt-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-2.5 text-center text-[10px] font-mono text-stone-600 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-400">
              <p className="font-bold">DOCUMENTO EQUIVALENTE POS (DIAN)</p>
              {settings?.dian_resolution && <p>{settings.dian_resolution}</p>}
              {order.dian_cuds && <p className="break-all">CUDS: {order.dian_cuds}</p>}
            </div>
          )}

          <p className="mt-3 text-center text-xs font-bold text-stone-500 dark:text-stone-400">
            {t(lang, 'receiptThanks')}
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap gap-2 border-t border-amber-200/80 bg-amber-50/70 p-3.5 dark:border-stone-700 dark:bg-[#14110F] shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-stone-300 bg-white py-2.5 text-xs font-extrabold text-stone-800 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#221C18] dark:text-stone-100 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>{t(lang, 'printReceipt')}</span>
          </button>
          <button
            type="button"
            onClick={handleEscPosPrint}
            data-testid="escpos-print-btn"
            className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-amber-300 bg-amber-100 py-2.5 text-xs font-extrabold text-amber-950 hover:bg-amber-200 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200 cursor-pointer"
          >
            <Cpu className="h-4 w-4" />
            <Download className="h-3.5 w-3.5" />
            <span>ESC/POS 58mm</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="receipt-close-btn"
            className="w-full rounded-2xl bg-[#E63946] py-2.5 font-display text-base font-bold text-white shadow hover:bg-[#C81D2B] cursor-pointer"
          >
            {t(lang, 'newOrderBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
