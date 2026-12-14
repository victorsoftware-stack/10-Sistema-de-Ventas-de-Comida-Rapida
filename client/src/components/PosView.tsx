import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Bike,
  CreditCard,
  Flame,
  Minus,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  calculateChangeCOP,
  COLOMBIAN_BILLS_COP,
  formatCOP,
  type BusinessSettings,
  type Category,
  type Customer,
  type Order,
  type OrderType,
  type PaymentMethod,
  type Product,
} from '@sabor/shared';
import { getCachedSettings, offlineDb } from '../db/offlineDb';
import { createOrderOfflineFirst } from '../sync/syncEngine';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';
import { buildColombianTransferQrPayload, generateQrDataUrl } from '../utils/qrHelper';
import { ProductModifierModal } from './ProductModifierModal';
import { ReceiptModal } from './ReceiptModal';

interface PosViewProps {
  onOrderCreated: (syncedImmediately: boolean) => void;
}

export function PosView({ onOrderCreated }: PosViewProps) {
  const {
    lang,
    user,
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    dataRevision,
    showToast,
  } = usePosStore();

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);

  // Checkout state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState('');
  const [deliveryFeeCop, setDeliveryFeeCop] = useState<number>(4000);
  const [orderNotes, setOrderNotes] = useState('');
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [discountCop, setDiscountCop] = useState<number>(0);
  const [cashReceived, setCashReceived] = useState<number>(0);
  const [transferQrUrl, setTransferQrUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      const [cats, prods, custs, cachedSettings] = await Promise.all([
        offlineDb.categories.orderBy('sort_order').toArray(),
        offlineDb.products.toArray(),
        offlineDb.customers.toArray(),
        getCachedSettings(),
      ]);
      if (!active) return;
      setCategories(cats);
      setProducts(prods);
      setCustomers(custs);
      setSettings(cachedSettings);
      if (cachedSettings?.default_delivery_fee_cop !== undefined) {
        setDeliveryFeeCop(cachedSettings.default_delivery_fee_cop);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [dataRevision]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category_id !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name_es.toLowerCase().includes(q) ||
        p.name_en.toLowerCase().includes(q) ||
        p.description_es.toLowerCase().includes(q) ||
        p.description_en.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, search]);

  const subtotalCop = useMemo(() => {
    return cart.reduce((sum, entry) => {
      const modSum = entry.modifiers.reduce((acc, m) => acc + m.price_cop, 0);
      return sum + (entry.product.price_cop + modSum) * entry.quantity;
    }, 0);
  }, [cart]);

  const maxDiscountCop = Math.floor(subtotalCop * (user?.role === 'ADMIN' ? 0.5 : 0.3));
  const safeDiscountCop = Math.min(Math.max(0, Math.round(discountCop || 0)), maxDiscountCop);
  const effectiveDeliveryFee = orderType === 'DELIVERY' ? Math.max(0, Math.round(deliveryFeeCop || 0)) : 0;
  const totalCop = Math.max(0, subtotalCop - safeDiscountCop + effectiveDeliveryFee);
  const changeCop = paymentMethod === 'CASH' ? calculateChangeCOP(totalCop, cashReceived) : 0;

  useEffect(() => {
    if (paymentMethod !== 'TRANSFER' || totalCop <= 0) {
      setTransferQrUrl('');
      return;
    }
    const payload = buildColombianTransferQrPayload(
      settings?.nequi_number || '3105550199',
      settings?.daviplata_number || '3105550199',
      totalCop,
      customerName || 'MOST'
    );
    generateQrDataUrl(payload, 150).then(setTransferQrUrl).catch(() => setTransferQrUrl(''));
  }, [paymentMethod, totalCop, settings, customerName]);

  function handleSelectCustomer(custId: string) {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => c.id === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setDeliveryAddress(found.address);
      setDeliveryNeighborhood(found.neighborhood);
      setDeliveryFeeCop(found.delivery_fee_cop);
      if (found.notes && !orderNotes) setOrderNotes(found.notes);
    }
  }

  async function handleCheckout() {
    if (!user || cart.length === 0) return;

    if (paymentMethod === 'CASH' && cashReceived < totalCop) {
      showToast('error', t(lang, 'insufficientCash'));
      return;
    }

    setSubmitting(true);
    try {
      const openShift = await offlineDb.cashShifts.where('status').equals('OPEN').first();
      const { order, syncedImmediately } = await createOrderOfflineFirst({
        user,
        shiftId: openShift?.id ?? null,
        customerId: selectedCustomerId || null,
        customerName,
        customerPhone,
        deliveryAddress: orderType === 'DELIVERY' ? deliveryAddress : '',
        deliveryNeighborhood: orderType === 'DELIVERY' ? deliveryNeighborhood : '',
        deliveryFeeCop: effectiveDeliveryFee,
        orderType,
        paymentMethod,
        discountCop: safeDiscountCop,
        amountPaidCop: paymentMethod === 'CASH' ? cashReceived : totalCop,
        notes: orderNotes,
        items: cart.map((c) => ({
          product: c.product,
          quantity: c.quantity,
          modifiers: c.modifiers,
          notes: c.notes,
        })),
      });

      clearCart();
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setDeliveryAddress('');
      setDeliveryNeighborhood('');
      setOrderNotes('');
      setDiscountCop(0);
      setCashReceived(0);
      setReceiptOrder(order);
      onOrderCreated(syncedImmediately);
      showToast(
        syncedImmediately ? 'success' : 'warning',
        syncedImmediately
          ? `${t(lang, 'receiptTitle')} (${order.order_number})`
          : t(lang, 'offlineOrderNotice')
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Error creating order');
    } finally {
      setSubmitting(false);
    }
  }

  function renderBadge(badge: Product['badge']) {
    if (!badge) return null;
    const styles: Record<string, { bg: string; label: string }> = {
      popular: { bg: 'bg-[#FFB703] text-stone-950', label: `🔥 ${t(lang, 'badgePopular')}` },
      spicy: { bg: 'bg-[#E63946] text-white', label: `🌶️ ${t(lang, 'badgeSpicy')}` },
      combo: { bg: 'bg-[#FB8500] text-white', label: `🎉 ${t(lang, 'badgeCombo')}` },
      new: { bg: 'bg-[#2A9D8F] text-white', label: `✨ ${t(lang, 'badgeNew')}` },
    };
    const st = styles[badge];
    return (
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow-sm ${st.bg}`}>
        {st.label}
      </span>
    );
  }

  return (
    <div className="mx-auto grid max-w-[1650px] grid-cols-1 gap-5 px-4 py-5 lg:grid-cols-12">
      {/* LEFT: Appetizing Menu Browser with Real Food Photography */}
      <section className="lg:col-span-8 space-y-4">
        <div className="rounded-3xl border border-amber-200/80 bg-white/90 p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              data-testid="menu-search-input"
              className="w-full rounded-2xl border-2 border-amber-200 bg-[#FFFBF2] pl-11 pr-4 py-2.5 text-sm font-bold text-stone-800 placeholder:text-stone-400 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-amber-50"
            />
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                selectedCategory === 'ALL'
                  ? 'bg-[#E63946] text-white shadow-md shadow-red-500/25'
                  : 'bg-amber-100/80 text-stone-700 hover:bg-amber-200 dark:bg-[#14110F] dark:text-stone-300 dark:hover:bg-stone-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t(lang, 'allCategories')}</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-[#E63946] text-white shadow-md shadow-red-500/25'
                    : 'bg-amber-100/80 text-stone-700 hover:bg-amber-200 dark:bg-[#14110F] dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                <Flame className="h-3.5 w-3.5 text-[#FB8500]" />
                <span>{lang === 'en' ? cat.name_en : cat.name_es}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((prod) => {
            const name = lang === 'en' ? prod.name_en : prod.name_es;
            const desc = lang === 'en' ? prod.description_en : prod.description_es;
            return (
              <article
                key={prod.id}
                data-testid={`product-card-${prod.id}`}
                className={`group flex flex-col overflow-hidden rounded-3xl border-2 bg-white shadow-sm transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-orange-900/10 dark:bg-[#221C18] ${
                  prod.available
                    ? 'border-amber-200/80 hover:border-[#FB8500] dark:border-stone-800 dark:hover:border-[#FFB703]'
                    : 'border-stone-200 opacity-60 grayscale dark:border-stone-800'
                }`}
              >
                <div className="relative aspect-[16/11] w-full overflow-hidden bg-amber-50 dark:bg-[#14110F]">
                  <img
                    src={prod.image_path}
                    alt={name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {renderBadge(prod.badge)}
                    {prod.stock_status === 'LOW' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-950/85 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        {lang === 'en' ? 'Low Stock' : 'Stock Bajo'}
                      </span>
                    )}
                  </div>
                  <div className="absolute bottom-3 right-3 rounded-2xl bg-stone-950/85 px-3 py-1 font-display text-base font-bold text-[#FFB703] shadow-lg backdrop-blur-sm">
                    {formatCOP(prod.price_cop, lang)}
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <h3 className="font-display text-lg font-bold leading-snug text-stone-900 dark:text-amber-50">
                      {name}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs font-semibold text-stone-500 dark:text-stone-400">
                      {desc}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!prod.available}
                      onClick={() => addToCart(prod, 1)}
                      data-testid={`quick-add-${prod.id}`}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#E63946] py-2.5 font-display text-sm font-bold text-white shadow-md shadow-red-500/20 hover:bg-[#C81D2B] active:scale-95 transition disabled:bg-stone-400 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{prod.available ? t(lang, 'addToCart') : t(lang, 'unavailable')}</span>
                    </button>
                    {prod.available && (
                      <button
                        type="button"
                        onClick={() => setCustomizingProduct(prod)}
                        title={t(lang, 'customize')}
                        data-testid={`customize-${prod.id}`}
                        className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-2.5 text-amber-900 hover:bg-amber-200 dark:border-stone-700 dark:bg-[#14110F] dark:text-[#FFB703] cursor-pointer"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* RIGHT: Smart Cart, CRM Delivery & Nequi/Daviplata QR Checkout */}
      <aside className="lg:col-span-4">
        <div className="sticky top-20 flex flex-col overflow-hidden rounded-3xl border-2 border-amber-300/80 bg-white shadow-xl shadow-orange-950/10 dark:border-stone-700 dark:bg-[#221C18]">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#E63946] to-[#FB8500] px-5 py-3.5 text-white">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-[#FFE066]" />
              <h2 className="font-display text-xl font-bold">{t(lang, 'cartTitle')}</h2>
              <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-xs font-extrabold">
                {cart.reduce((s, c) => s + c.quantity, 0)}
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold hover:bg-white/30 cursor-pointer"
              >
                {t(lang, 'clearCart')}
              </button>
            )}
          </div>

          <div className="max-h-[250px] overflow-y-auto p-4 space-y-2.5">
            {cart.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-4xl">🍔🌭🍟</p>
                <p className="font-display mt-2 text-lg font-bold text-stone-700 dark:text-stone-200">
                  {t(lang, 'cartEmpty')}
                </p>
                <p className="mt-1 text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {t(lang, 'cartEmptySub')}
                </p>
              </div>
            ) : (
              cart.map((entry) => {
                const modSum = entry.modifiers.reduce((s, m) => s + m.price_cop, 0);
                const lineCop = (entry.product.price_cop + modSum) * entry.quantity;
                return (
                  <div
                    key={entry.key}
                    className="flex items-start justify-between gap-2 rounded-2xl border border-amber-200/80 bg-[#FFFBF2] p-3 dark:border-stone-700 dark:bg-[#14110F]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-stone-900 dark:text-amber-50 truncate">
                        {lang === 'en' ? entry.product.name_en : entry.product.name_es}
                      </p>
                      {entry.modifiers.length > 0 && (
                        <p className="text-[11px] font-semibold text-[#2A9D8F]">
                          + {entry.modifiers.map((m) => (lang === 'en' ? m.label_en : m.label_es)).join(', ')}
                        </p>
                      )}
                      {entry.notes && (
                        <p className="text-[11px] italic text-amber-700 dark:text-amber-300">“{entry.notes}”</p>
                      )}
                      <p className="mt-1 text-xs font-extrabold text-[#E63946] dark:text-[#FFB703]">
                        {formatCOP(lineCop, lang)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateCartQty(entry.key, -1)}
                        className="rounded-xl bg-amber-100 p-1.5 text-stone-700 hover:bg-amber-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-extrabold">{entry.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(entry.key, 1)}
                        className="rounded-xl bg-amber-100 p-1.5 text-stone-700 hover:bg-amber-200 dark:bg-stone-800 dark:text-stone-200 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCart(entry.key)}
                        className="ml-1 rounded-xl p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t-2 border-dashed border-amber-200 p-4 space-y-2.5 bg-amber-50/40 dark:border-stone-700 dark:bg-[#1A1512]">
            {/* Order Type */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'DINE_IN', label: t(lang, 'orderTypeDineIn'), icon: Utensils },
                  { id: 'TAKEOUT', label: t(lang, 'orderTypeTakeout'), icon: ShoppingBag },
                  { id: 'DELIVERY', label: t(lang, 'orderTypeDelivery'), icon: Bike },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOrderType(id)}
                  data-testid={`order-type-${id}`}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold transition cursor-pointer ${
                    orderType === id
                      ? 'bg-[#FFB703] text-stone-950 shadow-sm'
                      : 'bg-white text-stone-600 border border-amber-200 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Frequent Customer Picker + Delivery Details */}
            {customers.length > 0 && (
              <select
                value={selectedCustomerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-200"
              >
                <option value="">
                  {lang === 'en' ? '⚡ Pick frequent customer (optional)...' : '⚡ Elegir cliente frecuente (opcional)...'}
                </option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.phone} ({c.neighborhood || 'Barrio'})
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                maxLength={70}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value.replace(/[<>]/g, ''))}
                placeholder={t(lang, 'customerPlaceholder')}
                data-testid="checkout-customer-input"
                className="rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-800 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
              />
              <input
                type="text"
                maxLength={24}
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value.replace(/[<>]/g, ''))}
                placeholder="WhatsApp / Tel"
                className="rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-stone-800 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
              />
            </div>

            {orderType === 'DELIVERY' && (
              <div className="space-y-1.5 rounded-2xl border border-orange-300/80 bg-orange-50/70 p-2.5 dark:border-orange-900/50 dark:bg-orange-950/20">
                <input
                  type="text"
                  maxLength={140}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value.replace(/[<>]/g, ''))}
                  placeholder={lang === 'en' ? 'Delivery street address' : 'Dirección exacta de entrega'}
                  className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={deliveryNeighborhood}
                    onChange={(e) => setDeliveryNeighborhood(e.target.value.replace(/[<>]/g, ''))}
                    placeholder={lang === 'en' ? 'Neighborhood' : 'Barrio'}
                    className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                  />
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={deliveryFeeCop}
                    onChange={(e) => setDeliveryFeeCop(Math.max(0, Number(e.target.value) || 0))}
                    placeholder="Domicilio COP"
                    className="rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-right text-xs font-extrabold dark:border-stone-700 dark:bg-[#14110F]"
                  />
                </div>
              </div>
            )}

            <input
              type="text"
              maxLength={180}
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value.replace(/[<>]/g, ''))}
              placeholder={t(lang, 'orderNotesPlaceholder')}
              className="w-full rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
            />

            {/* Payment Method */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'CASH', label: t(lang, 'payCash'), icon: Banknote },
                  { id: 'TRANSFER', label: t(lang, 'payTransfer'), icon: Smartphone },
                  { id: 'CARD', label: t(lang, 'payCard'), icon: CreditCard },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaymentMethod(id)}
                  data-testid={`pay-${id}`}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold transition cursor-pointer ${
                    paymentMethod === id
                      ? 'bg-[#2A9D8F] text-white shadow-sm'
                      : 'bg-white text-stone-600 border border-amber-200 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Nequi / Daviplata Scannable QR Preview */}
            {paymentMethod === 'TRANSFER' && transferQrUrl && (
              <div className="flex items-center gap-3 rounded-2xl border border-purple-300 bg-purple-50/80 p-2.5 dark:border-purple-900/60 dark:bg-purple-950/30">
                <img src={transferQrUrl} alt="QR Nequi Daviplata" className="h-20 w-20 rounded-xl border border-purple-200 bg-white p-1" />
                <div className="text-[11px] leading-snug">
                  <p className="flex items-center gap-1 font-extrabold text-purple-900 dark:text-purple-200">
                    <QrCode className="h-3.5 w-3.5" />
                    QR Nequi / Daviplata
                  </p>
                  <p className="font-mono font-bold text-stone-700 dark:text-stone-200">
                    Nequi: {settings?.nequi_number || '3105550199'}
                  </p>
                  <p className="font-mono font-bold text-stone-700 dark:text-stone-200">
                    Daviplata: {settings?.daviplata_number || '3105550199'}
                  </p>
                  <p className="font-extrabold text-[#E63946] dark:text-[#FFB703]">
                    {formatCOP(totalCop, lang, true)}
                  </p>
                </div>
              </div>
            )}

            {/* Totals */}
            <div className="space-y-1 rounded-2xl bg-white p-3 border border-amber-200/80 dark:bg-[#14110F] dark:border-stone-700">
              <div className="flex items-center justify-between text-xs font-bold text-stone-600 dark:text-stone-400">
                <span>{t(lang, 'subtotal')}</span>
                <span>{formatCOP(subtotalCop, lang)}</span>
              </div>
              {effectiveDeliveryFee > 0 && (
                <div className="flex items-center justify-between text-xs font-bold text-stone-600 dark:text-stone-400">
                  <span>{lang === 'en' ? 'Delivery' : 'Domicilio'}</span>
                  <span>+{formatCOP(effectiveDeliveryFee, lang)}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-stone-600 dark:text-stone-400">
                <span>{t(lang, 'discount')}</span>
                <input
                  type="number"
                  min={0}
                  max={maxDiscountCop}
                  step={500}
                  value={discountCop || ''}
                  onChange={(e) => setDiscountCop(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0"
                  className="w-24 rounded-lg border border-amber-200 bg-amber-50/50 px-2 py-0.5 text-right text-xs font-extrabold text-stone-800 dark:border-stone-700 dark:bg-[#221C18] dark:text-white"
                />
              </div>
              <div className="flex items-center justify-between border-t border-amber-100 pt-1.5 font-display text-xl font-bold text-[#E63946] dark:border-stone-800 dark:text-[#FFB703]">
                <span>{t(lang, 'totalToPay')}</span>
                <span data-testid="cart-total-cop">{formatCOP(totalCop, lang, true)}</span>
              </div>
            </div>

            {paymentMethod === 'CASH' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-stone-700 dark:text-stone-300">
                    {t(lang, 'cashReceived')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setCashReceived(totalCop)}
                      data-testid="exact-cash-btn"
                      className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 cursor-pointer"
                    >
                      {t(lang, 'exactAmount')}
                    </button>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={cashReceived || ''}
                      onChange={(e) => setCashReceived(Math.max(0, Number(e.target.value) || 0))}
                      data-testid="cash-received-input"
                      placeholder="0"
                      className="w-28 rounded-xl border-2 border-amber-300 bg-white px-2.5 py-1 text-right text-sm font-extrabold text-stone-900 dark:border-stone-600 dark:bg-[#14110F] dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {COLOMBIAN_BILLS_COP.map((bill) => (
                    <button
                      key={bill}
                      type="button"
                      onClick={() => setCashReceived((prev) => prev + bill)}
                      className="rounded-xl border border-amber-300/80 bg-white py-1 text-xs font-extrabold text-stone-800 hover:bg-[#FFB703] hover:text-stone-950 transition dark:border-stone-700 dark:bg-[#221C18] dark:text-amber-200 cursor-pointer"
                    >
                      +{formatCOP(bill, lang)}
                    </button>
                  ))}
                </div>

                {cashReceived >= totalCop && totalCop > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-emerald-100/90 px-3 py-1.5 text-xs font-extrabold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                    <span>{t(lang, 'changeDue')}</span>
                    <span data-testid="change-due-cop">{formatCOP(changeCop, lang, true)}</span>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0 || submitting}
              onClick={handleCheckout}
              data-testid="checkout-submit-btn"
              className="w-full rounded-2xl bg-[#E63946] py-3 font-display text-lg font-bold text-white shadow-lg shadow-red-500/30 hover:bg-[#C81D2B] active:scale-[0.99] transition disabled:opacity-45 cursor-pointer"
            >
              {submitting ? t(lang, 'processingSale') : t(lang, 'confirmSale')}
            </button>
          </div>
        </div>
      </aside>

      {customizingProduct && (
        <ProductModifierModal
          product={customizingProduct}
          onClose={() => setCustomizingProduct(null)}
          onConfirm={(qty, mods, notes) => {
            addToCart(customizingProduct, qty, mods, notes);
            setCustomizingProduct(null);
          }}
        />
      )}

      {receiptOrder && <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />}
    </div>
  );
}
