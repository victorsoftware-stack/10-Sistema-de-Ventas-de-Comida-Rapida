import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Megaphone, QrCode, Send } from 'lucide-react';
import { formatCOP, type Product } from '@sabor/shared';
import { offlineDb } from '../db/offlineDb';
import { t } from '../i18n/translations';
import { usePosStore } from '../store/usePosStore';
import {
  buildWhatsappPromoCaption,
  renderFlyerToCanvas,
  type FlyerConfig,
  type FlyerFormat,
  type FlyerPalette,
} from '../utils/flyerCanvas';
import { generateQrDataUrl } from '../utils/qrHelper';

export function FlyerStudioView() {
  const { lang, theme, dataRevision, showToast } = usePosStore();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'prod-burger-doble-smash',
    'prod-hotdog-especial',
    'prod-salchi-suprema',
    'prod-combo-barrio',
  ]);
  const [format, setFormat] = useState<FlyerFormat>('square');
  const [palette, setPalette] = useState<FlyerPalette>(theme === 'dark' ? 'night' : 'fire');
  const [headline, setHeadline] = useState(
    lang === 'en' ? 'CRAVING REAL BARRIO FLAVOR?' : '¡ANTOJO DE COMIDA RÁPIDA HOY!'
  );
  const [subheadline, setSubheadline] = useState(
    lang === 'en'
      ? 'Hot off the grill · Delivered fast to your door in the neighborhood'
      : 'Recién salido de la parrilla · Domicilios rápidos en todo el barrio'
  );
  const [badgeText, setBadgeText] = useState(lang === 'en' ? 'HOT & FRESH' : 'DOMICILIO YA');
  const [whatsapp, setWhatsapp] = useState('+57 310 555 0199');
  const [address, setAddress] = useState('Calle 45 #12-30 · Todos los días 4:00 PM – 11:30 PM');
  const [copied, setCopied] = useState(false);
  const [menuQrDataUrl, setMenuQrDataUrl] = useState('');

  const publicMenuUrl = typeof window !== 'undefined' ? `${window.location.origin}/menu` : 'http://localhost:4000/menu';

  useEffect(() => {
    generateQrDataUrl(publicMenuUrl, 240).then(setMenuQrDataUrl).catch(() => {});
  }, [publicMenuUrl]);

  useEffect(() => {
    let active = true;
    offlineDb.products.toArray().then((list) => {
      if (!active) return;
      setProducts(list);
      setSelectedIds((prev) => {
        const valid = prev.filter((id) => list.some((p) => p.id === id));
        return valid.length > 0 ? valid : list.slice(0, 4).map((p) => p.id);
      });
    });
    return () => {
      active = false;
    };
  }, [dataRevision]);

  const selectedProducts = useMemo(() => {
    return selectedIds
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
  }, [products, selectedIds]);

  const flyerConfig: FlyerConfig = useMemo(
    () => ({
      format,
      palette,
      lang,
      brandName: t(lang, 'brandName'),
      headline,
      subheadline,
      badgeText,
      whatsapp,
      address,
      products: selectedProducts,
    }),
    [format, palette, lang, headline, subheadline, badgeText, whatsapp, address, selectedProducts]
  );

  useEffect(() => {
    if (!canvasRef.current || selectedProducts.length === 0) return;
    renderFlyerToCanvas(canvasRef.current, flyerConfig);
  }, [flyerConfig, selectedProducts.length]);

  const caption = useMemo(() => buildWhatsappPromoCaption(flyerConfig), [flyerConfig]);

  function toggleProduct(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  function handleDownloadPng() {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = `sabor-de-barrio-${format}-${lang}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
    showToast('success', t(lang, 'flyerDownloaded'));
  }

  function handleDownloadMenuQr() {
    if (!menuQrDataUrl) return;
    const link = document.createElement('a');
    link.download = 'sabor-de-barrio-menu-qr.png';
    link.href = menuQrDataUrl;
    link.click();
    showToast('success', lang === 'en' ? 'Table QR code downloaded!' : '¡Código QR del menú descargado!');
  }

  async function handleCopyCaption() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      showToast('success', t(lang, 'flyerCopied'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('error', 'Clipboard unavailable');
    }
  }

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(caption)}`;

  return (
    <div className="mx-auto max-w-[1550px] px-4 py-6 space-y-5">
      <div>
        <h2 className="font-display text-3xl font-bold text-stone-900 dark:text-amber-50 flex items-center gap-2.5">
          <Megaphone className="h-8 w-8 text-[#E63946] dark:text-[#FFB703]" />
          <span>{t(lang, 'flyerTitle')}</span>
        </h2>
        <p className="text-sm font-semibold text-stone-500 dark:text-stone-400">
          {t(lang, 'flyerSubtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: Studio Controls + Public Menu QR Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-3xl border-2 border-amber-200/80 bg-white p-5 space-y-4 shadow-sm dark:border-stone-800 dark:bg-[#221C18]">
            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide text-stone-500 mb-2">
                {t(lang, 'flyerFormat')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'square', label: t(lang, 'formatSquare') },
                    { id: 'story', label: t(lang, 'formatStory') },
                    { id: 'promo', label: t(lang, 'formatPromo') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFormat(item.id)}
                    data-testid={`flyer-format-${item.id}`}
                    className={`rounded-2xl border-2 px-2.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                      format === item.id
                        ? 'border-[#E63946] bg-red-50 text-[#C81D2B] dark:border-[#FFB703] dark:bg-amber-950/50 dark:text-amber-200'
                        : 'border-amber-200 bg-[#FFFBF2] text-stone-700 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wide text-stone-500 mb-2">
                {t(lang, 'flyerPalette')}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'fire', label: t(lang, 'paletteFire'), swatch: 'from-[#B91C1C] to-[#FB8500]' },
                    { id: 'night', label: t(lang, 'paletteNight'), swatch: 'from-[#14110F] to-[#3B261A]' },
                    { id: 'fresh', label: t(lang, 'paletteFresh'), swatch: 'from-[#FFFBF2] to-[#FDE8C8]' },
                  ] as const
                ).map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => setPalette(pal.id)}
                    className={`rounded-2xl border-2 p-2 text-left transition cursor-pointer ${
                      palette === pal.id
                        ? 'border-[#E63946] ring-2 ring-red-400/40 dark:border-[#FFB703]'
                        : 'border-amber-200 dark:border-stone-700'
                    }`}
                  >
                    <div className={`h-5 w-full rounded-lg bg-gradient-to-r ${pal.swatch} mb-1.5 border border-black/10`} />
                    <p className="text-[11px] font-extrabold leading-tight text-stone-800 dark:text-stone-200">
                      {pal.label}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                maxLength={60}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                data-testid="flyer-headline-input"
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-sm font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <input
                type="text"
                maxLength={100}
                value={subheadline}
                onChange={(e) => setSubheadline(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  maxLength={24}
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                />
                <input
                  type="text"
                  maxLength={28}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
                />
              </div>
              <input
                type="text"
                maxLength={90}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-[#FFFBF2] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-[#14110F]"
              />
            </div>

            <div>
              <p className="text-xs font-extrabold uppercase tracking-wide text-stone-500 mb-2">
                {t(lang, 'flyerSelectProducts')} ({selectedProducts.length}/4)
              </p>
              <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {products.map((prod) => {
                  const chosen = selectedIds.includes(prod.id);
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => toggleProduct(prod.id)}
                      className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs transition cursor-pointer ${
                        chosen
                          ? 'border-[#E63946] bg-red-50 font-extrabold text-[#C81D2B] dark:border-[#FFB703] dark:bg-amber-950/40 dark:text-amber-200'
                          : 'border-amber-200/70 bg-[#FFFBF2] font-semibold text-stone-700 dark:border-stone-700 dark:bg-[#14110F] dark:text-stone-300'
                      }`}
                    >
                      <img src={prod.image_path} alt="" className="h-8 w-8 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{lang === 'en' ? prod.name_en : prod.name_es}</p>
                        <p className="text-[11px] text-[#2A9D8F] font-extrabold">{formatCOP(prod.price_cop, lang)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Table Public QR Code Generator */}
          <div className="rounded-3xl border-2 border-purple-300/80 bg-white p-4 dark:border-purple-900/50 dark:bg-[#221C18]">
            <div className="flex items-center gap-4">
              {menuQrDataUrl && (
                <img
                  src={menuQrDataUrl}
                  alt="Menú QR Público"
                  data-testid="public-menu-qr-img"
                  className="h-28 w-28 rounded-2xl border-2 border-purple-200 bg-white p-1 shrink-0"
                />
              )}
              <div className="space-y-2 min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-display text-lg font-bold text-purple-900 dark:text-purple-200">
                  <QrCode className="h-5 w-5" />
                  <span>{lang === 'en' ? 'Public Digital QR Menu' : 'QR de Menú Digital para Mesas'}</span>
                </p>
                <p className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {lang === 'en'
                    ? 'Customers scan to browse real photos and send orders straight to your kitchen!'
                    : 'Tus clientes escanean el QR, ven las fotos reales y envían el pedido directo a cocina.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadMenuQr}
                    className="flex items-center gap-1 rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-purple-700 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{lang === 'en' ? 'Download QR PNG' : 'Descargar QR'}</span>
                  </button>
                  <a
                    href="/menu"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 rounded-xl border border-purple-300 px-3 py-1.5 text-xs font-extrabold text-purple-800 hover:bg-purple-50 dark:border-purple-700 dark:text-purple-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>/menu</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* WhatsApp / Instagram Caption Box */}
          <div className="rounded-3xl border-2 border-emerald-300/70 bg-white p-4 space-y-3 dark:border-emerald-900/60 dark:bg-[#221C18]">
            <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              {t(lang, 'flyerCaptionPreview')}
            </p>
            <pre className="whitespace-pre-wrap rounded-2xl bg-emerald-50/70 p-3 font-sans text-xs font-semibold text-stone-800 dark:bg-[#14110F] dark:text-stone-200">
              {caption}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyCaption}
                data-testid="copy-wa-caption-btn"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-stone-900 py-2.5 text-xs font-extrabold text-amber-300 hover:bg-stone-800 cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{t(lang, 'flyerCopyText')}</span>
              </button>
              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] py-2.5 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
              >
                <Send className="h-4 w-4" />
                <span>{t(lang, 'flyerOpenWa')}</span>
              </a>
            </div>
          </div>
        </div>

        {/* RIGHT: Live High-Res Canvas Preview */}
        <div className="lg:col-span-7">
          <div className="sticky top-20 rounded-3xl border-2 border-amber-300/80 bg-white p-5 shadow-xl dark:border-stone-700 dark:bg-[#221C18]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900 dark:bg-stone-800 dark:text-amber-300">
                Canvas HD · Fotos Reales · 100% Offline Export
              </span>
              <button
                type="button"
                onClick={handleDownloadPng}
                data-testid="download-flyer-png-btn"
                className="flex items-center gap-2 rounded-2xl bg-[#E63946] px-5 py-2.5 font-display text-base font-bold text-white shadow-lg shadow-red-500/30 hover:bg-[#C81D2B] cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>{t(lang, 'flyerDownloadPng')}</span>
              </button>
            </div>

            <div className="flex items-center justify-center rounded-2xl bg-stone-100 p-4 dark:bg-[#14110F]">
              <canvas
                ref={canvasRef}
                data-testid="flyer-preview-canvas"
                className="max-h-[680px] w-auto max-w-full rounded-2xl shadow-2xl"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
