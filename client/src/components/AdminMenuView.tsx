import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Database,
  Download,
  ImagePlus,
  Pencil,
  Plus,
  Save,
  Settings,
  Trash2,
  UserPlus,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  formatCOP,
  type BusinessSettings,
  type Category,
  type ManagedUser,
  type Product,
  type ProductBadge,
  type UserRole,
} from '@sabor/shared';
import { apiClient } from '../api/client';
import { offlineDb, setMeta } from '../db/offlineDb';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

const REAL_PHOTO_PRESETS = [
  { path: '/images/burger.jpg', label: 'Hamburguesa Smash (Foto Real)' },
  { path: '/images/chicken-burger.jpg', label: 'Pollo Crispy BBQ (Foto Real)' },
  { path: '/images/hotdog.jpg', label: 'Perro Caliente Especial (Foto Real)' },
  { path: '/images/choriperro.jpg', label: 'Choriperro a la Brasa (Foto Real)' },
  { path: '/images/salchipapa.jpg', label: 'Salchipapa Suprema (Foto Real)' },
  { path: '/images/loaded-fries.jpg', label: 'Papas Locas Cheddar (Foto Real)' },
  { path: '/images/wings.jpg', label: 'Alitas BBQ & Aros (Foto Real)' },
  { path: '/images/combo.jpg', label: 'Combo del Barrio (Foto Real)' },
  { path: '/images/drinks.jpg', label: 'Limonada Coco & Oreo (Foto Real)' },
  { path: '/images/juice.jpg', label: 'Jugo Maracuyá & Gaseosa (Foto Real)' },
  { path: '/images/desserts.jpg', label: 'Churros & Brownie (Foto Real)' },
];

interface AdminMenuViewProps {
  onCatalogChanged: () => void;
}

export function AdminMenuView({ onCatalogChanged }: AdminMenuViewProps) {
  const { lang, isOnline, dataRevision, showToast } = usePosStore();
  const [subTab, setSubTab] = useState<'menu' | 'users' | 'settings'>('menu');

  // Menu state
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
  const [imagePath, setImagePath] = useState('/images/burger.jpg');
  const [badge, setBadge] = useState<ProductBadge>(null);
  const [available, setAvailable] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  // Users state
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('CASHIER');
  const [newPassword, setNewPassword] = useState('');

  // Business Settings (Nequi, DIAN, Delivery)
  const [settings, setSettings] = useState<BusinessSettings | null>(null);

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

  useEffect(() => {
    if (!isOnline) return;
    if (subTab === 'users') {
      apiClient.getUsers().then((r) => setUsers(r.users)).catch(() => {});
    } else if (subTab === 'settings') {
      apiClient.getSettings().then((r) => setSettings(r.settings)).catch(() => {});
    }
  }, [subTab, isOnline]);

  function openNewForm() {
    setEditing(null);
    setCategoryId(categories[0]?.id ?? 'cat-burgers');
    setNameEs('');
    setNameEn('');
    setDescEs('');
    setDescEn('');
    setPriceCop(15000);
    setImagePath('/images/burger.jpg');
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

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('error', lang === 'en' ? 'Image must be <= 2MB' : 'La imagen debe pesar máximo 2MB');
      return;
    }
    setUploadingPhoto(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Read error'));
        reader.readAsDataURL(file);
      });
      const res = await apiClient.uploadProductImage(dataUrl);
      setImagePath(res.image_path);
      showToast('success', lang === 'en' ? 'Photo uploaded & validated!' : '¡Foto subida y validada (Anti-Malware)!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSaveProduct(e: FormEvent) {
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

  async function handleDeleteProduct(prod: Product) {
    if (!isOnline) return;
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

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiClient.createUser({
        username: newUsername.trim(),
        name: newFullName.trim(),
        role: newRole,
        password: newPassword,
        must_change_password: true,
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      showToast('success', lang === 'en' ? 'User created!' : '¡Usuario creado!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not create user');
    }
  }

  async function handleToggleUserActive(u: ManagedUser) {
    try {
      const res = await apiClient.updateUser(u.id, { active: !u.active });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? res.user : x)));
      showToast('success', `${res.user.username}: ${res.user.active ? 'Activo' : 'Desactivado'}`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await apiClient.updateSettings(settings);
      setSettings(res.settings);
      await setMeta('business_settings', res.settings);
      showToast('success', lang === 'en' ? 'Business & DIAN settings saved!' : '¡Configuración de negocio y DIAN guardada!');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Settings failed');
    }
  }

  return (
    <div className="mx-auto max-w-[1550px] px-4 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
            <UtensilsCrossed className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
            <span>{lang === 'en' ? 'Administration Center' : 'Centro de Administración'}</span>
          </h2>
          <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
            {t(lang, 'adminSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('menu')}
            className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer ${
              subTab === 'menu'
                ? 'bg-[#E63946] text-white shadow'
                : 'bg-white border border-amber-200 text-stone-700 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            <span>{lang === 'en' ? 'Menu & Photos' : 'Menú y Fotos Reales'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('users')}
            data-testid="admin-subtab-users"
            className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer ${
              subTab === 'users'
                ? 'bg-[#2A9D8F] text-white shadow'
                : 'bg-white border border-amber-200 text-stone-700 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{lang === 'en' ? 'Users & Roles' : 'Usuarios y Claves'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            data-testid="admin-subtab-settings"
            className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer ${
              subTab === 'settings'
                ? 'bg-[#FB8500] text-white shadow'
                : 'bg-white border border-amber-200 text-stone-700 dark:bg-[#221C18] dark:border-stone-700 dark:text-stone-200'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>{lang === 'en' ? 'DIAN, Nequi & Backup' : 'DIAN, Nequi y Backup'}</span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-2xl border border-amber-400 bg-amber-100/80 px-4 py-3 text-xs font-extrabold text-amber-950 dark:bg-amber-950/50 dark:text-amber-200">
          ⚠️ {t(lang, 'adminRequiresOnline')}
        </div>
      )}

      {/* SUBTAB 1: MENU & REAL PHOTO UPLOADS */}
      {subTab === 'menu' && (
        <div className="space-y-4">
          <div className="flex justify-end">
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

          {showForm && (
            <form
              onSubmit={handleSaveProduct}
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
                  <input required value={nameEs} onChange={(e) => setNameEs(e.target.value)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldNameEn')}</label>
                  <input required value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldDescEs')}</label>
                  <input required value={descEs} onChange={(e) => setDescEs(e.target.value)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldDescEn')}</label>
                  <input required value={descEn} onChange={(e) => setDescEn(e.target.value)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-semibold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldCategory')}</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]">
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'en' ? c.name_en : c.name_es}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldPriceCop')}</label>
                  <input type="number" required min={500} step={500} value={priceCop} onChange={(e) => setPriceCop(Number(e.target.value) || 500)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>

                {/* Real Photo Picker + Secure Local File Upload */}
                <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center rounded-2xl border border-amber-200 bg-amber-50/40 p-3 dark:border-stone-700 dark:bg-[#14110F]">
                  <img src={imagePath} alt="Preview" className="sm:col-span-2 h-20 w-20 rounded-2xl object-cover border-2 border-amber-300" />
                  <div className="sm:col-span-6">
                    <label className="block text-xs font-extrabold text-stone-500 mb-1">{t(lang, 'fieldImage')}</label>
                    <select
                      value={REAL_PHOTO_PRESETS.some((o) => o.path === imagePath) ? imagePath : ''}
                      onChange={(e) => e.target.value && setImagePath(e.target.value)}
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#221C18]"
                    >
                      {!REAL_PHOTO_PRESETS.some((o) => o.path === imagePath) && (
                        <option value="">Foto subida ({imagePath})</option>
                      )}
                      {REAL_PHOTO_PRESETS.map((opt) => (
                        <option key={opt.path} value={opt.path}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2A9D8F] px-3 py-2.5 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer">
                      <ImagePlus className="h-4 w-4" />
                      <span>{uploadingPhoto ? 'Subiendo...' : lang === 'en' ? 'Upload Real Photo' : 'Subir Foto Propia'}</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <select value={badge ?? ''} onChange={(e) => setBadge((e.target.value || null) as ProductBadge)} className="rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]">
                    <option value="">Sin etiqueta</option>
                    <option value="popular">Popular</option>
                    <option value="spicy">Spicy / Picante</option>
                    <option value="combo">Combo</option>
                    <option value="new">New / Nuevo</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
                    <input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} className="h-4 w-4 accent-[#E63946]" />
                    <span>{t(lang, 'fieldAvailable')}</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-extrabold cursor-pointer">
                  {t(lang, 'cancel')}
                </button>
                <button type="submit" disabled={saving} className="flex items-center gap-1.5 rounded-xl bg-[#2A9D8F] px-5 py-2 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer">
                  <Save className="h-4 w-4" />
                  <span>{t(lang, 'saveProduct')}</span>
                </button>
              </div>
            </form>
          )}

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
                        <img src={prod.image_path} alt="" className="h-12 w-12 rounded-xl object-cover" />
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
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${prod.available ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-400'}`}>
                        {prod.available ? 'Activo' : t(lang, 'unavailable')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button type="button" disabled={!isOnline} onClick={() => openEditForm(prod)} className="inline-flex items-center gap-1 rounded-xl border border-amber-300 px-3 py-1.5 text-xs font-extrabold hover:bg-amber-100 disabled:opacity-40 dark:border-stone-700 cursor-pointer">
                        <Pencil className="h-3.5 w-3.5" />
                        {t(lang, 'editProduct')}
                      </button>
                      <button type="button" disabled={!isOnline} onClick={() => handleDeleteProduct(prod)} className="inline-flex items-center gap-1 rounded-xl border border-red-300 px-3 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-900 cursor-pointer">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 2: USER & ROLE MANAGEMENT */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateUser} className="lg:col-span-4 rounded-3xl border-2 border-amber-200/80 bg-white p-5 space-y-3 h-fit dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-[#2A9D8F]" />
              <span>{lang === 'en' ? 'Create Staff Account' : 'Crear Cajero / Admin'}</span>
            </h3>
            <input required value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="Usuario (ej. juan.caja)" className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
            <input required value={newFullName} onChange={(e) => setNewFullName(e.target.value)} placeholder="Nombre completo" className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
            <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]">
              <option value="CASHIER">Cajero/a (CASHIER)</option>
              <option value="ADMIN">Administrador (ADMIN)</option>
            </select>
            <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Clave fuerte (Mayús + minús + número)" className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
            <button type="submit" disabled={!isOnline} className="w-full rounded-2xl bg-[#2A9D8F] py-2.5 text-xs font-extrabold text-white hover:bg-teal-700 disabled:opacity-45 cursor-pointer">
              {lang === 'en' ? 'Create User' : 'Crear Usuario'}
            </button>
          </form>

          <div className="lg:col-span-8 overflow-x-auto rounded-3xl border-2 border-amber-200/80 bg-white dark:border-stone-800 dark:bg-[#221C18]">
            <table className="w-full text-left text-xs">
              <thead className="bg-amber-50/70 font-extrabold uppercase text-stone-600 dark:bg-[#14110F] dark:text-stone-300">
                <tr>
                  <th className="px-4 py-3">Usuario</th>
                  <th className="px-4 py-3">Nombre</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 dark:divide-stone-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-mono font-extrabold">{u.username}</td>
                    <td className="px-4 py-3 font-bold">{u.name}</td>
                    <td className="px-4 py-3 font-extrabold text-[#E63946] dark:text-[#FFB703]">{u.role}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 font-extrabold ${u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                        {u.active ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => handleToggleUserActive(u)} className="rounded-xl border border-amber-300 px-3 py-1 font-extrabold hover:bg-amber-100 dark:border-stone-700 cursor-pointer">
                        {u.active ? 'Desactivar' : 'Activar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: BUSINESS SETTINGS (NEQUI, DIAN POS, BACKUP) */}
      {subTab === 'settings' && settings && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveSettings} className="lg:col-span-8 rounded-3xl border-2 border-amber-200/80 bg-white p-6 space-y-4 dark:border-stone-800 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold">
              {lang === 'en' ? 'Store Identity, Nequi/Daviplata QR & DIAN POS Settings' : 'Datos del Local, Nequi/Daviplata y Resolución DIAN POS'}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">Razón Social</label>
                <input value={settings.legal_name} onChange={(e) => setSettings({ ...settings, legal_name: e.target.value })} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">NIT</label>
                <input value={settings.nit} onChange={(e) => setSettings({ ...settings, nit: e.target.value })} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">Cuenta Nequi</label>
                <input value={settings.nequi_number} onChange={(e) => setSettings({ ...settings, nequi_number: e.target.value })} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">Cuenta Daviplata</label>
                <input value={settings.daviplata_number} onChange={(e) => setSettings({ ...settings, daviplata_number: e.target.value })} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">Resolución DIAN POS</label>
                <input value={settings.dian_resolution} onChange={(e) => setSettings({ ...settings, dian_resolution: e.target.value })} className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-500 mb-1">Prefijo Numeración / Domicilio Base (COP)</label>
                <div className="grid grid-cols-2 gap-2">
                  <input value={settings.dian_prefix} onChange={(e) => setSettings({ ...settings, dian_prefix: e.target.value })} className="rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
                  <input type="number" min={0} step={500} value={settings.default_delivery_fee_cop} onChange={(e) => setSettings({ ...settings, default_delivery_fee_cop: Number(e.target.value) || 0 })} className="rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]" />
                </div>
              </div>
            </div>
            <button type="submit" disabled={!isOnline} className="flex items-center gap-2 rounded-2xl bg-[#2A9D8F] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-teal-700 cursor-pointer">
              <Save className="h-4 w-4" />
              <span>{lang === 'en' ? 'Save Settings' : 'Guardar Configuración'}</span>
            </button>
          </form>

          {/* Database Backup Card */}
          <div className="lg:col-span-4 rounded-3xl border-2 border-emerald-300/80 bg-white p-6 space-y-4 h-fit dark:border-emerald-900/50 dark:bg-[#221C18]">
            <h3 className="font-display text-xl font-bold flex items-center gap-2">
              <Database className="h-6 w-6 text-[#2A9D8F]" />
              <span>{lang === 'en' ? 'Database Backup' : 'Respaldo de Base de Datos'}</span>
            </h3>
            <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              {lang === 'en'
                ? 'Downloads an atomic SQLite snapshot (VACUUM INTO) containing all sales, menu, inventory, CRM, and OWASP audit logs.'
                : 'Descarga una copia atómica exacta (.sqlite) con ventas, menú, inventario, clientes y auditoría OWASP.'}
            </p>
            <a
              href="/api/admin/backup/download"
              download
              data-testid="download-backup-btn"
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#E63946] py-3 text-xs font-extrabold text-white shadow hover:bg-[#C81D2B]"
            >
              <Download className="h-4 w-4" />
              <span>{lang === 'en' ? 'Download SQLite Backup' : 'Descargar Backup (.sqlite)'}</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
