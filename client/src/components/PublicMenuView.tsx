import { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  Globe,
  Minus,
  Moon,
  Plus,
  Send,
  ShoppingBag,
  Sun,
  Utensils,
} from 'lucide-react';
import {
  formatCOP,
  type Category,
  type OrderType,
  type PaymentMethod,
  type Product,
} from '@sabor/shared';
import { apiClient } from '../api/client';
import { usePosStore } from '../store/usePosStore';

interface PublicCartLine {
  product: Product;
  quantity: number;
}

export function PublicMenuView() {
  const { lang, toggleLang, theme, toggleTheme } = usePosStore();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [store, setStore] = useState<{
    brand_name_es: string;
    brand_name_en: string;
    address: string;
    whatsapp: string;
    nequi_number: string;
    daviplata_number: string;
    default_delivery_fee_cop: number;
  } | null>(null);
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [cart, setCart] = useState<PublicCartLine[]>([]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TRANSFER');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<{ order_number: string; total_cop: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getPublicMenu()
      .then((res) => {
        setCategories(res.categories);
        setProducts(res.products);
        setStore(res.store);
      })
      .catch(() => setError(lang === 'en' ? 'Menu currently offline.' : 'Menú temporalmente fuera de línea.'));
  }, [lang]);

  function addItem(product: Product) {
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product.id === product.id);
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x));
      }
      return [...prev, { product, quantity: 1 }];
    });
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((x) => (x.product.id === productId ? { ...x, quantity: x.quantity + delta } : x))
        .filter((x) => x.quantity > 0)
    );
  }

  const subtotal = useMemo(() => cart.reduce((s, c) => s + c.product.price_cop * c.quantity, 0), [cart]);
  const deliveryFee = orderType === 'DELIVERY' ? (store?.default_delivery_fee_cop ?? 4000) : 0;
  const total = subtotal + deliveryFee;

  async function handleSendDirect() {
    if (cart.length === 0 || customerName.trim().length < 2) {
      setError(lang === 'en' ? 'Please enter your name and add at least 1 dish.' : 'Escribe tu nombre y agrega al menos 1 plato.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.createPublicOrder({
        idempotency_key: `qr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        delivery_address: deliveryAddress.trim(),
        delivery_neighborhood: deliveryNeighborhood.trim(),
        order_type: orderType,
        payment_method: paymentMethod,
        notes: notes.trim(),
        items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity, modifier_ids: [] })),
      });
      setConfirmedOrder({ order_number: res.order.order_number, total_cop: res.order.total_cop });
      setCart([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setSubmitting(false);
    }
  }

  const waDigits = (store?.whatsapp || '573105550199').replace(/[^\d]/g, '');
  const waText = encodeURIComponent(
    [
      `🍔 *Pedido Menú QR - ${store?.brand_name_es || 'Sabor de Barrio'}*`,
      `👤 ${customerName || 'Cliente'} ${customerPhone ? `(${customerPhone})` : ''}`,
      `📦 Tipo: ${orderType}`,
      deliveryAddress ? `📍 ${deliveryAddress} (${deliveryNeighborhood})` : '',
      '',
      ...cart.map(
        (c) => `• ${c.quantity}x ${lang === 'en' ? c.product.name_en : c.product.name_es} — ${formatCOP(c.product.price_cop * c.quantity, lang)}`
      ),
      '',
      deliveryFee > 0 ? `🛵 Domicilio: ${formatCOP(deliveryFee, lang)}` : '',
      `💰 *TOTAL: ${formatCOP(total, lang, true)}*`,
      `💳 Pago: ${paymentMethod}`,
      notes ? `📝 Nota: ${notes}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  );

  const visibleProducts = products.filter((p) => selectedCat === 'ALL' || p.category_id === selectedCat);

  return (
    <div className="min-h-screen bg-[#FFFBF2] text-stone-900 dark:bg-[#14110F] dark:text-amber-50">
      {/* Storefront Hero Header */}
      <header className="sticky top-0 z-30 border-b border-amber-200 bg-gradient-to-r from-[#E63946] via-[#DC2626] to-[#FB8500] text-white shadow-lg">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <img src="/icons/logo.svg" alt="" className="h-10 w-10 rounded-xl shadow" />
            <div>
              <h1 className="font-display text-2xl font-bold leading-tight">
                {(lang === 'en' ? store?.brand_name_en : store?.brand_name_es) || 'Sabor de Barrio'}
              </h1>
              <p className="text-xs font-semibold text-amber-100">
                {store?.address || 'Menú Digital QR · Pedidos en Vivo'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="flex items-center gap-1 rounded-full bg-white/20 px-3 py-1.5 text-xs font-extrabold backdrop-blur-sm hover:bg-white/30 cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-full bg-white/20 p-2 backdrop-blur-sm hover:bg-white/30 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-[#FFE066]" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-12">
        {/* Menu List */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCat('ALL')}
              className={`rounded-full px-4 py-1.5 text-xs font-extrabold cursor-pointer ${
                selectedCat === 'ALL'
                  ? 'bg-[#E63946] text-white shadow'
                  : 'bg-amber-100 text-stone-700 dark:bg-[#221C18] dark:text-stone-200'
              }`}
            >
              {lang === 'en' ? 'Full Menu' : 'Todo el Menú'}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCat(cat.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-extrabold cursor-pointer ${
                  selectedCat === cat.id
                    ? 'bg-[#E63946] text-white shadow'
                    : 'bg-amber-100 text-stone-700 dark:bg-[#221C18] dark:text-stone-200'
                }`}
              >
                {lang === 'en' ? cat.name_en : cat.name_es}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {visibleProducts.map((prod) => (
              <article
                key={prod.id}
                className="overflow-hidden rounded-3xl border-2 border-amber-200/80 bg-white shadow-sm dark:border-stone-800 dark:bg-[#221C18]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden">
                  <img
                    src={prod.image_path}
                    alt={lang === 'en' ? prod.name_en : prod.name_es}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-2.5 right-2.5 rounded-2xl bg-stone-950/85 px-3 py-1 font-display text-base font-bold text-[#FFB703]">
                    {formatCOP(prod.price_cop, lang)}
                  </span>
                </div>
                <div className="p-4">
                  <h3 className="font-display text-lg font-bold">
                    {lang === 'en' ? prod.name_en : prod.name_es}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-stone-500 dark:text-stone-400">
                    {lang === 'en' ? prod.description_en : prod.description_es}
                  </p>
                  <button
                    type="button"
                    onClick={() => addItem(prod)}
                    data-testid={`public-add-${prod.id}`}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-[#E63946] py-2 font-display text-sm font-bold text-white hover:bg-[#C81D2B] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{lang === 'en' ? 'Add to My Order' : 'Agregar a mi Pedido'}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Self-Order Basket */}
        <aside className="lg:col-span-4">
          <div className="sticky top-20 rounded-3xl border-2 border-amber-300 bg-white p-5 shadow-xl space-y-4 dark:border-stone-700 dark:bg-[#221C18]">
            <h2 className="font-display text-2xl font-bold text-[#E63946] dark:text-[#FFB703] flex items-center gap-2">
              <ShoppingBag className="h-6 w-6" />
              <span>{lang === 'en' ? 'Your Order' : 'Tu Pedido'}</span>
            </h2>

            {confirmedOrder && (
              <div
                data-testid="public-order-confirmed"
                className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 text-emerald-950 dark:bg-emerald-950/50 dark:text-emerald-100"
              >
                <p className="flex items-center gap-1.5 font-display text-lg font-bold">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  {lang === 'en' ? 'Order Sent to Kitchen!' : '¡Pedido enviado a cocina!'}
                </p>
                <p className="mt-1 font-mono text-sm font-extrabold">#{confirmedOrder.order_number}</p>
                <p className="text-xs font-bold">{formatCOP(confirmedOrder.total_cop, lang, true)}</p>
              </div>
            )}

            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs font-semibold text-stone-500">
                {lang === 'en' ? 'Tap any dish to start your order.' : 'Toca los platos que te provoquen para armar tu pedido.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {cart.map((c) => (
                  <div
                    key={c.product.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFFBF2] p-2.5 text-xs dark:bg-[#14110F]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold truncate">{lang === 'en' ? c.product.name_en : c.product.name_es}</p>
                      <p className="font-extrabold text-[#E63946] dark:text-[#FFB703]">
                        {formatCOP(c.product.price_cop * c.quantity, lang)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => updateQty(c.product.id, -1)} className="rounded-lg bg-amber-100 p-1 dark:bg-stone-800 cursor-pointer">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-5 text-center font-extrabold">{c.quantity}</span>
                      <button type="button" onClick={() => updateQty(c.product.id, 1)} className="rounded-lg bg-amber-100 p-1 dark:bg-stone-800 cursor-pointer">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Order Type */}
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'DINE_IN', label: lang === 'en' ? 'Table' : 'En Mesa', icon: Utensils },
                  { id: 'TAKEOUT', label: lang === 'en' ? 'Pickup' : 'Recoger', icon: ShoppingBag },
                  { id: 'DELIVERY', label: lang === 'en' ? 'Delivery' : 'Domicilio', icon: Bike },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOrderType(id)}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold cursor-pointer ${
                    orderType === id
                      ? 'bg-[#FFB703] text-stone-950'
                      : 'border border-amber-200 bg-[#FFFBF2] dark:border-stone-700 dark:bg-[#14110F]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={lang === 'en' ? 'Your name *' : 'Tu nombre *'}
                data-testid="public-customer-name"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={lang === 'en' ? 'WhatsApp / Phone' : 'Celular / WhatsApp'}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              {orderType === 'DELIVERY' && (
                <>
                  <input
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder={lang === 'en' ? 'Delivery address' : 'Dirección de entrega'}
                    className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                  />
                  <input
                    value={deliveryNeighborhood}
                    onChange={(e) => setDeliveryNeighborhood(e.target.value)}
                    placeholder={lang === 'en' ? 'Neighborhood' : 'Barrio'}
                    className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                  />
                </>
              )}
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              >
                <option value="TRANSFER">Nequi / Daviplata ({store?.nequi_number || '3105550199'})</option>
                <option value="CASH">{lang === 'en' ? 'Cash on delivery/table' : 'Efectivo'}</option>
                <option value="CARD">{lang === 'en' ? 'Card' : 'Tarjeta / Datáfono'}</option>
              </select>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'en' ? 'Table # or special instructions' : 'Mesa # o indicaciones (ej. sin cebolla)'}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>

            <div className="rounded-2xl bg-amber-50 p-3 text-xs space-y-1 dark:bg-[#14110F]">
              <div className="flex justify-between font-bold">
                <span>Subtotal</span>
                <span>{formatCOP(subtotal, lang)}</span>
              </div>
              {deliveryFee > 0 && (
                <div className="flex justify-between font-bold">
                  <span>{lang === 'en' ? 'Delivery' : 'Domicilio'}</span>
                  <span>{formatCOP(deliveryFee, lang)}</span>
                </div>
              )}
              <div className="flex justify-between font-display text-lg font-bold text-[#E63946] dark:text-[#FFB703]">
                <span>TOTAL</span>
                <span>{formatCOP(total, lang, true)}</span>
              </div>
            </div>

            {error && <p className="text-xs font-bold text-red-600">{error}</p>}

            <button
              type="button"
              disabled={cart.length === 0 || submitting}
              onClick={handleSendDirect}
              data-testid="public-submit-order"
              className="w-full rounded-2xl bg-[#E63946] py-3 font-display text-base font-bold text-white shadow hover:bg-[#C81D2B] disabled:opacity-45 cursor-pointer"
            >
              {lang === 'en' ? 'Send Order to Kitchen' : 'Enviar Pedido Directo a Cocina'}
            </button>

            <a
              href={`https://wa.me/${waDigits}?text=${waText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] py-2.5 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
            >
              <Send className="h-4 w-4" />
              <span>{lang === 'en' ? 'Or Order via WhatsApp' : 'O Enviar Pedido por WhatsApp'}</span>
            </a>
          </div>
        </aside>
      </main>
    </div>
  );
}
