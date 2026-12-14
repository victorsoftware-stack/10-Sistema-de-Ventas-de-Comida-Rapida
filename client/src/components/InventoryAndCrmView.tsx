import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Boxes, MapPin, Phone, Plus, Save, Search, Users } from 'lucide-react';
import { formatCOP, type Customer, type Ingredient } from '@sabor/shared';
import { apiClient } from '../api/client';
import { offlineDb } from '../db/offlineDb';
import { usePosStore } from '../store/usePosStore';

interface InventoryAndCrmViewProps {
  onDataChanged: () => void;
}

export function InventoryAndCrmView({ onDataChanged }: InventoryAndCrmViewProps) {
  const { lang, isOnline, dataRevision, showToast } = usePosStore();
  const [subTab, setSubTab] = useState<'inventory' | 'crm'>('inventory');
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [searchCust, setSearchCust] = useState('');

  // New / Edit Customer form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [deliveryFee, setDeliveryFee] = useState(4000);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([offlineDb.ingredients.toArray(), offlineDb.customers.toArray()]).then(([ings, custs]) => {
      if (!active) return;
      setIngredients(ings.sort((a, b) => Number(a.stock_qty <= a.min_stock_qty) < Number(b.stock_qty <= b.min_stock_qty) ? 1 : -1));
      setCustomers(custs.sort((a, b) => b.orders_count - a.orders_count));
    });
    return () => {
      active = false;
    };
  }, [dataRevision]);

  async function handleRestock(ing: Ingredient, delta: number) {
    if (!isOnline) {
      showToast('warning', lang === 'en' ? 'Go Online to update master stock.' : 'Conéctate Online para ajustar inventario.');
      return;
    }
    try {
      const res = await apiClient.adjustIngredient(ing.id, { delta_qty: delta });
      await offlineDb.ingredients.put(res.ingredient);
      onDataChanged();
      showToast(
        'success',
        `${lang === 'en' ? ing.name_en : ing.name_es}: ${res.ingredient.stock_qty} ${res.ingredient.unit}`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Stock adjustment failed');
    }
  }

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      showToast('warning', lang === 'en' ? 'Go Online to save CRM customer.' : 'Conéctate Online para guardar cliente.');
      return;
    }
    try {
      const res = await apiClient.upsertCustomer({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        neighborhood: neighborhood.trim(),
        delivery_fee_cop: Math.max(0, deliveryFee),
        notes: notes.trim(),
      });
      await offlineDb.customers.put(res.customer);
      setName('');
      setPhone('');
      setAddress('');
      setNeighborhood('');
      setDeliveryFee(4000);
      setNotes('');
      onDataChanged();
      showToast('success', lang === 'en' ? 'Customer saved!' : '¡Cliente frecuente guardado!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not save customer');
    }
  }

  const lowCount = ingredients.filter((i) => i.stock_qty <= i.min_stock_qty).length;
  const filteredCustomers = customers.filter((c) => {
    const q = searchCust.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.neighborhood.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <Boxes className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
            <span>{lang === 'en' ? 'Ingredients Stock & Neighborhood CRM' : 'Inventario de Insumos y Clientes Frecuentes'}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {lang === 'en'
              ? 'Automatic recipe deduction on every sale + delivery customer directory.'
              : 'Descuento automático por receta en cada venta y directorio de vecinos para domicilios.'}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            data-testid="subtab-inventory"
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-[#E63946] text-white shadow'
                : 'bg-white border border-amber-200 text-stone-700 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
            }`}
          >
            <Boxes className="h-4 w-4" />
            <span>{lang === 'en' ? 'Ingredients Stock' : 'Insumos y Recetas'}</span>
            {lowCount > 0 && (
              <span className="rounded-full bg-[#FFB703] px-1.5 text-[10px] text-stone-950">{lowCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('crm')}
            data-testid="subtab-crm"
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer ${
              subTab === 'crm'
                ? 'bg-[#2A9D8F] text-white shadow'
                : 'bg-white border border-amber-200 text-stone-700 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{lang === 'en' ? 'Delivery Customers' : 'Clientes / Domicilios'} ({customers.length})</span>
          </button>
        </div>
      </div>

      {subTab === 'inventory' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ingredients.map((ing) => {
            const isOut = ing.stock_qty <= 0;
            const isLow = ing.stock_qty <= ing.min_stock_qty;
            return (
              <div
                key={ing.id}
                data-testid={`ingredient-card-${ing.id}`}
                className={`rounded-3xl border-2 bg-white p-5 shadow-sm dark:bg-[#221C18] ${
                  isOut
                    ? 'border-red-500'
                    : isLow
                    ? 'border-amber-400'
                    : 'border-amber-200/80 dark:border-stone-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-bold text-stone-900 dark:text-amber-50">
                      {lang === 'en' ? ing.name_en : ing.name_es}
                    </h3>
                    <p className="text-xs font-semibold text-stone-500">
                      {lang === 'en' ? 'Unit cost' : 'Costo unitario'}: {formatCOP(ing.cost_cop, lang)} / {ing.unit}
                    </p>
                  </div>
                  {isLow && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[10px] font-extrabold text-red-800 dark:bg-red-950/60 dark:text-red-200">
                      <AlertTriangle className="h-3 w-3" />
                      {isOut ? (lang === 'en' ? 'OUT' : 'AGOTADO') : (lang === 'en' ? 'LOW' : 'BAJO')}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <div>
                    <span className="font-display text-3xl font-bold text-[#E63946] dark:text-[#FFB703]">
                      {ing.stock_qty}
                    </span>
                    <span className="ml-1.5 text-xs font-bold uppercase text-stone-500">{ing.unit}</span>
                  </div>
                  <span className="text-xs font-bold text-stone-400">
                    Min: {ing.min_stock_qty} {ing.unit}
                  </span>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => handleRestock(ing, -1)}
                    className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-extrabold hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 cursor-pointer"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => handleRestock(ing, 10)}
                    data-testid={`restock-10-${ing.id}`}
                    className="flex-1 rounded-xl bg-[#2A9D8F] py-1.5 text-xs font-extrabold text-white hover:bg-teal-700 disabled:opacity-40 cursor-pointer"
                  >
                    +10 {ing.unit}
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => handleRestock(ing, 25)}
                    className="flex-1 rounded-xl bg-[#FFB703] py-1.5 text-xs font-extrabold text-stone-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
                  >
                    +25 {ing.unit}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Add/Update Customer Form */}
          <form
            onSubmit={handleSaveCustomer}
            className="lg:col-span-4 rounded-3xl border-2 border-amber-200/80 bg-white p-5 space-y-3 shadow-sm h-fit dark:border-stone-800 dark:bg-[#221C18]"
          >
            <h3 className="font-display text-xl font-bold flex items-center gap-2">
              <Plus className="h-5 w-5 text-[#2A9D8F]" />
              <span>{lang === 'en' ? 'Save Frequent Customer' : 'Registrar Cliente de Barrio'}</span>
            </h3>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={lang === 'en' ? 'Full name' : 'Nombre del cliente'}
              className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="WhatsApp / Celular (ej. 3105551234)"
              className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={lang === 'en' ? 'Street address & apartment' : 'Dirección y apto / casa'}
              className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder={lang === 'en' ? 'Neighborhood' : 'Barrio'}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <input
                type="number"
                min={0}
                step={500}
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(Number(e.target.value) || 0)}
                placeholder="Tarifa domicilio COP"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={lang === 'en' ? 'Preferences (e.g. extra pink sauce)' : 'Preferencias (ej. sin cebolla, paga Nequi)'}
              className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-[#14110F]"
            />
            <button
              type="submit"
              disabled={!isOnline}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#2A9D8F] py-2.5 text-xs font-extrabold text-white hover:bg-teal-700 disabled:opacity-45 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{lang === 'en' ? 'Save Customer' : 'Guardar Cliente'}</span>
            </button>
          </form>

          {/* Customer Directory */}
          <div className="lg:col-span-8 space-y-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400" />
              <input
                value={searchCust}
                onChange={(e) => setSearchCust(e.target.value)}
                placeholder={lang === 'en' ? 'Search by name, phone, neighborhood...' : 'Buscar por nombre, celular o barrio...'}
                className="w-full rounded-2xl border-2 border-amber-200 bg-white pl-10 pr-4 py-2.5 text-xs font-bold dark:border-stone-700 dark:bg-[#221C18]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredCustomers.map((c) => (
                <div
                  key={c.id}
                  className="rounded-3xl border-2 border-amber-200/80 bg-white p-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-display text-lg font-bold text-stone-900 dark:text-amber-50">{c.name}</h4>
                      <p className="flex items-center gap-1 text-xs font-bold text-[#2A9D8F]">
                        <Phone className="h-3.5 w-3.5" />
                        {c.phone}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900 dark:bg-stone-800 dark:text-amber-300">
                        {c.orders_count} {lang === 'en' ? 'orders' : 'pedidos'}
                      </span>
                      <p className="mt-1 text-xs font-extrabold text-[#E63946] dark:text-[#FFB703]">
                        {formatCOP(c.total_spent_cop, lang)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FB8500]" />
                    <span>
                      {c.address || '—'} {c.neighborhood ? `· ${c.neighborhood}` : ''} ({formatCOP(c.delivery_fee_cop, lang)})
                    </span>
                  </p>
                  {c.notes && (
                    <p className="mt-1.5 text-[11px] italic text-stone-500 dark:text-stone-400">“{c.notes}”</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
