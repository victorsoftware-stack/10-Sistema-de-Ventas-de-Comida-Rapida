import { describe, expect, it } from 'vitest';
import { calculateChangeCOP, COLOMBIAN_BILLS_COP, formatCOP, type Product } from '@sabor/shared';
import { translations } from '../../client/src/i18n/translations.js';
import { buildWhatsappPromoCaption } from '../../client/src/utils/flyerCanvas.js';

describe('Functional: Colombian Currency (COP), Bilingual i18n & Promo Flyer Copy', () => {
  it('formats Colombian Pesos (COP) with dot thousands separators', () => {
    expect(formatCOP(16500, 'es')).toBe('$16.500');
    expect(formatCOP(24900, 'es', true)).toBe('$24.900 COP');
    expect(formatCOP(24900, 'en', true)).toBe('COP $24.900');
    expect(formatCOP(1200000, 'es')).toBe('$1.200.000');
    expect(formatCOP(0, 'es')).toBe('$0');
  });

  it('computes cash change accurately using Colombian bills', () => {
    expect(COLOMBIAN_BILLS_COP).toContain(50000);
    expect(calculateChangeCOP(24900, 50000)).toBe(25100);
    expect(calculateChangeCOP(16500, 16500)).toBe(0);
    expect(calculateChangeCOP(20000, 10000)).toBe(0);
  });

  it('maintains 100% key parity between Spanish (es) and English (en) translations', () => {
    const esKeys = Object.keys(translations.es).sort();
    const enKeys = Object.keys(translations.en).sort();
    expect(esKeys).toEqual(enKeys);
    expect(esKeys.length).toBeGreaterThan(100);
  });

  it('generates ready-to-share WhatsApp promo captions in Spanish and English with COP prices', () => {
    const sampleProducts: Product[] = [
      {
        id: 'prod-1',
        category_id: 'cat-burgers',
        name_es: 'Doble Smash Cheddar',
        name_en: 'Double Smash Cheddar',
        description_es: 'Deliciosa',
        description_en: 'Delicious',
        price_cop: 23500,
        image_path: '/images/burger.svg',
        badge: 'popular',
        available: true,
        version: 1,
        updated_at: new Date().toISOString(),
      },
    ];

    const esCaption = buildWhatsappPromoCaption({
      format: 'square',
      palette: 'fire',
      lang: 'es',
      brandName: 'Sabor de Barrio',
      headline: '¡NOCHE DE BURGERS!',
      subheadline: 'Pide ya',
      badgeText: 'HOY',
      whatsapp: '+57 310 555 0199',
      address: 'Calle 45 #12-30',
      products: sampleProducts,
    });

    expect(esCaption).toContain('SABOR DE BARRIO');
    expect(esCaption).toContain('Doble Smash Cheddar');
    expect(esCaption).toContain('$23.500 COP');
    expect(esCaption).toContain('Nequi');

    const enCaption = buildWhatsappPromoCaption({
      format: 'story',
      palette: 'night',
      lang: 'en',
      brandName: 'Barrio Bites',
      headline: 'BURGER NIGHT!',
      subheadline: 'Order fast',
      badgeText: 'HOT',
      whatsapp: '+57 310 555 0199',
      address: '45th St',
      products: sampleProducts,
    });

    expect(enCaption).toContain('BARRIO BITES');
    expect(enCaption).toContain('COP $23.500');
    expect(enCaption).toContain('Order now via WhatsApp');
  });
});
