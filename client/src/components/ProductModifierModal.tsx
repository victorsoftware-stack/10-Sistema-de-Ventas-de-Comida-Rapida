import { useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import { formatCOP, QUICK_MODIFIERS, type OrderModifier, type Product } from '@sabor/shared';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';

interface ProductModifierModalProps {
  product: Product;
  onClose: () => void;
  onConfirm: (quantity: number, modifiers: OrderModifier[], notes: string) => void;
}

export function ProductModifierModal({ product, onClose, onConfirm }: ProductModifierModalProps) {
  const { lang } = usePosStore();
  const [quantity, setQuantity] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const selectedMods = QUICK_MODIFIERS.filter((m) => selectedIds.includes(m.id));
  const modsTotal = selectedMods.reduce((sum, m) => sum + m.price_cop, 0);
  const finalTotal = (product.price_cop + modsTotal) * quantity;

  function toggleModifier(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border-2 border-amber-300 bg-[#FFFBF2] shadow-2xl dark:border-stone-700 dark:bg-[#221C18]">
        {/* Header */}
        <div className="flex items-center gap-4 bg-gradient-to-r from-[#E63946] to-[#FB8500] p-4 text-white">
          <img
            src={product.image_path}
            alt={lang === 'en' ? product.name_en : product.name_es}
            className="h-16 w-16 rounded-2xl border-2 border-white/60 object-cover shadow"
          />
          <div className="flex-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-100">
              {t(lang, 'modifiersTitle')}
            </p>
            <h3 className="font-display text-xl font-bold leading-tight">
              {lang === 'en' ? product.name_en : product.name_es}
            </h3>
            <p className="text-sm font-extrabold text-[#FFE066]">
              {formatCOP(product.price_cop, lang)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-white/20 p-2 hover:bg-white/30 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Modifiers */}
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-2.5">
              {t(lang, 'extrasSubtitle')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_MODIFIERS.map((mod) => {
                const checked = selectedIds.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => toggleModifier(mod.id)}
                    className={`flex items-center justify-between rounded-2xl border-2 px-3.5 py-2.5 text-left text-xs font-bold transition cursor-pointer ${
                      checked
                        ? 'border-[#E63946] bg-red-50 text-[#C81D2B] dark:border-[#FFB703] dark:bg-amber-950/40 dark:text-amber-200'
                        : 'border-amber-200/80 bg-white text-stone-700 hover:border-amber-400 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-200'
                    }`}
                  >
                    <span>{lang === 'en' ? mod.label_en : mod.label_es}</span>
                    <span className="font-extrabold text-[#2A9D8F]">
                      {mod.price_cop > 0 ? `+${formatCOP(mod.price_cop, lang)}` : 'Gratis'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kitchen note */}
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wide text-stone-500 dark:text-stone-400 mb-1.5">
              {t(lang, 'itemNotesLabel')}
            </label>
            <input
              type="text"
              maxLength={120}
              value={notes}
              onChange={(e) => setNotes(e.target.value.replace(/[<>]/g, ''))}
              placeholder={t(lang, 'itemNotesPlaceholder')}
              className="w-full rounded-2xl border-2 border-amber-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-stone-800 focus:border-[#E63946] focus:outline-none dark:border-stone-700 dark:bg-[#14110F] dark:text-white"
            />
          </div>

          {/* Quantity & Confirm */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-amber-200/70 dark:border-stone-700">
            <div className="flex items-center gap-2 rounded-2xl border-2 border-amber-200 bg-white px-2 py-1 dark:border-stone-700 dark:bg-[#14110F]">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="rounded-xl p-2 hover:bg-amber-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center font-display text-lg font-bold">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(25, q + 1))}
                className="rounded-xl p-2 hover:bg-amber-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onConfirm(quantity, selectedMods, notes)}
              data-testid="confirm-modifier-add"
              className="flex-1 rounded-2xl bg-[#E63946] px-5 py-3 font-display text-base font-bold text-white shadow-lg shadow-red-500/30 hover:bg-[#C81D2B] cursor-pointer"
            >
              {t(lang, 'addWithPrice')} · {formatCOP(finalTotal, lang)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
