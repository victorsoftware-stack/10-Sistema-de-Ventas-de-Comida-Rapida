import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Save, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { formatCOP, type Category, type Product, type ProductBadge } from '@sabor/shared';
import { apiClient } from '../api/client';
import { offlineDb } from '../db/offlineDb';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

const SAFE_ARTWORK_OPTIONS = [
  { path: '/images/burger.svg', label: 'Hamburguesa Smash' },
  { path: '/images/chicken-burger.svg', label: 'Pollo Crispy BBQ' },
  { path: '/images/hotdog.svg', label: 'Perro Caliente' },
  { path: '/images/salchipapa.svg', label: 'Salchipapa & Papas' },
  { path: '/images/wings.svg', label: 'Alitas BBQ & Aros' },
  { path: '/images/combo.svg', label: 'Combo del Barrio' },
  { path: '/images/drinks.svg', label: 'Bebidas & Malteadas' },
  { path: '/images/desserts.svg', label: 'Churros & Postres' },
];

interface AdminMenuViewProps {
  onCatalogChanged: () => void;
}

export function AdminMenuView({ onCatalogChanged }: AdminMenuViewProps) {
  const { lang, isOnline, dataRevision, showToast } = usePosStore();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [categoryId, setCategoryId] = useState('cat-burgers');
  const [nameEs, setNameEs] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descEs, setDescEs] = useState('');
  const [descEn, setDescEn] = useState('');
  const [priceCop, setPriceCop] = useState(15000);
  const [imagePath, setImagePath] = useState('/images/burger.svg');
  const [badge, setBadge] = useState<ProductBadge>(null);
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([offlineDb.categories.orderBy('sort_order').toArray(), offlineDb.products.toArray()]).then(
      ([cats, prods]) => {
        if (!active) return;
        setCategories(cats);
        setProducts(prods);
      }
    );
    return () => {
      active = false;
    };
  }, [dataRevision]);

  function openNewForm() {
    setEditing(null);
    setCategoryId(categories[0]?.id ?? 'cat-burgers');
    setNameEs('');
    setNameEn('');
    setDescEs('');
    setDescEn('');
    setPriceCop(15000);
    setImagePath('/images/burger.svg');
    setBadge('new');
    setAvailable(true);
    setShowForm(true);
  }

  function openEditForm(prod: Product) {
    setEditing(prod);
    setCategoryId(prod.category_id);
    setNameEs(prod.name_es);
    setNameEn(prod.name_en);
    setDescEs(prod.description_es);
    setDescEn(prod.description_en);
    setPriceCop(prod.price_cop);
    setImagePath(prod.image_path);
    setBadge(prod.badge);
    setAvailable(prod.available);
    setShowForm(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!isOnline) {
      showToast('warning', t(lang, 'adminRequiresOnline'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        category_id: categoryId,
        name_es: nameEs.trim(),
        name_en: nameEn.trim(),
        description_es: descEs.trim(),
        description_en: descEn.trim(),
        price_cop: Math.round(priceCop),
        image_path: imagePath,
        badge,
        available,
      };
      if (editing) {
        const res = await apiClient.updateProduct(editing.id, payload);
        await offlineDb.products.put(res.product);
      } else {
        const res = await apiClient.createProduct(payload);
        await offlineDb.products.put(res.product);
      }
      setShowForm(false);
      onCatalogChanged();
      showToast('success', lang === 'es' ? 'Menú actualizado y sincronizado.' : 'Menu updated and synced.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(prod: Product) {
    if (!isOnline) {
      showToast('warning', t(lang, 'adminRequiresOnline'));
      return;
    }
    try {
      const res = await apiClient.deleteProduct(prod.id);
      if (res.soft_disabled) {
        await offlineDb.products.put({ ...prod, available: false });
      } else {
        await offlineDb.products.delete(prod.id);
      }
      onCatalogChanged();
      showToast('success', lang === 'es' ? 'Plato actualizado.' : 'Dish updated.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed');
    }
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <UtensilsCrossed className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
            <span>{t(lang, 'adminTitle')}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {t(lang, 'adminSubtitle')}
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline}
          onClick={openNewForm}
          data-testid="admin-add-product-btn"
          className="flex items-center gap-2 rounded-2xl bg-[#E63946] px-5 py-2.5 font-display text-base font-bold text-white shadow-lg shadow-red-500/25 hover:bg-[#C81D2B] disabled:opacity-45 cursor-pointer"
        >
          <Plus className="h-5 w-5" />
          <span>{t(lang, 'addProductBtn')}</span>
        </button>
      </div>

      {!isOnline && (
        <div className="rounded-2xl border border-amber-400 bg-amber-100/80 px-4 py-3 text-xs font-extrabold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
          ⚠️ {t(lang, 'adminRequiresOnline')}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-3xl border-2 border-[#E63946] bg-white p-6 shadow-xl space-y-4 dark:border-[#FFB703] dark:bg-[#221C18]"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-xl font-bold">
              {editing ? t(lang, 'editProduct') : t(lang, 'addProductBtn')}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-full p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldNameEs')}</label>
              <input
                required
                value={nameEs}
                onChange={(e) => setNameEs(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldNameEn')}</label>
              <input
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldDescEs')}</label>
              <input
                required
                value={descEs}
                onChange={(e) => setDescEs(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldDescEn')}</label>
              <input
                required
                value={descEn}
                onChange={(e) => setDescEn(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldCategory')}</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'en' ? c.name_en : c.name_es}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldPriceCop')}</label>
              <input
                type="number"
                required
                min={500}
                step={500}
                value={priceCop}
                onChange={(e) => setPriceCop(Number(e.target.value) || 500)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldImage')}</label>
              <select
                value={imagePath}
                onChange={(e) => setImagePath(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              >
                {SAFE_ARTWORK_OPTIONS.map((opt) => (
                  <option key={opt.path} value={opt.path}>
                    {opt.label} ({opt.path})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-4 pt-5">
              <select
                value={badge ?? ''}
                onChange={(e) => setBadge((e.target.value || null) as ProductBadge)}
                className="rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              >
                <option value="">Sin etiqueta</option>
                <option value="popular">Popular</option>
                <option value="spicy">Spicy / Picante</option>
                <option value="combo">Combo</option>
                <option value="new">New / Nuevo</option>
              </select>
              <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={available}
                  onChange={(e) => setAvailable(e.target.checked)}
                  className="h-4 w-4 accent-[#E63946]"
                />
                <span>{t(lang, 'fieldAvailable')}</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-extrabold cursor-pointer"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-[#2A9D8F] px-5 py-2 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>{t(lang, 'saveProduct')}</span>
            </button>
          </div>
        </form>
      )}

      {/* Products Table */}
      <div className="overflow-x-auto rounded-3xl border-2 border-amber-200/80 bg-white shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-amber-200 bg-amber-50/70 text-xs font-extrabold uppercase text-stone-600 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-300">
            <tr>
              <th className="px-4 py-3">Plato / Dish</th>
              <th className="px-4 py-3">Precio (COP)</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-amber-100 dark:divide-stone-800">
            {products.map((prod) => (
              <tr key={prod.id} className="hover:bg-amber-50/40 dark:hover:bg-[#1B1613]">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <img src={prod.image_path} alt="" className="h-11 w-11 rounded-xl object-cover" />
                    <div>
                      <p className="font-display font-bold text-stone-900 dark:text-amber-50">
                        {prod.name_es} <span className="text-xs font-sans text-stone-400">/ {prod.name_en}</span>
                      </p>
                      <p className="text-xs text-stone-500 line-clamp-1">{prod.description_es}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 font-display font-bold text-[#E63946] dark:text-[#FFB703]">
                  {formatCOP(prod.price_cop, lang, true)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      prod.available
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-400'
                    }`}
                  >
                    {prod.available ? 'Activo' : t(lang, 'unavailable')}
                  </span>
                </td>
                <td className="px-4 py-3 text-right space-x-2">
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => openEditForm(prod)}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-300 px-3 py-1.5 text-xs font-extrabold hover:bg-amber-100 disabled:opacity-40 dark:border-stone-700 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t(lang, 'editProduct')}
                  </button>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => handleDelete(prod)}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-300 px-3 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900 dark:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
