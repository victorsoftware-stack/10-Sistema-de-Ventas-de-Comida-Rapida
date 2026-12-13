import type { Language } from './types.js';

/**
 * Formats integer Colombian Pesos (COP) with thousands dots (e.g. $18.500 or COP $18.500).
 */
export function formatCOP(amount: number, lang: Language = 'es', includeCode = false): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (includeCode) {
    return lang === 'en' ? `COP ${sign}$${formatted}` : `${sign}$${formatted} COP`;
  }
  return `${sign}$${formatted}`;
}

/**
 * Common Colombian bank notes for one-tap cash checkout.
 */
export const COLOMBIAN_BILLS_COP = [2000, 5000, 10000, 20000, 50000, 100000] as const;

export function calculateChangeCOP(totalCop: number, paidCop: number): number {
  return Math.max(0, Math.round(paidCop) - Math.round(totalCop));
}
