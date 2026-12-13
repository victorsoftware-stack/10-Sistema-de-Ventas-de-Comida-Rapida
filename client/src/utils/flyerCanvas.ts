import { formatCOP, type Language, type Product } from '@sabor/shared';

export type FlyerFormat = 'square' | 'story' | 'promo';
export type FlyerPalette = 'fire' | 'night' | 'fresh';

export interface FlyerConfig {
  format: FlyerFormat;
  palette: FlyerPalette;
  lang: Language;
  brandName: string;
  headline: string;
  subheadline: string;
  badgeText: string;
  whatsapp: string;
  address: string;
  products: Product[];
}

export const FLYER_DIMENSIONS: Record<FlyerFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
  promo: { width: 1200, height: 900 },
};

const PALETTES: Record<
  FlyerPalette,
  {
    bgStart: string;
    bgEnd: string;
    cardBg: string;
    cardBorder: string;
    textPrimary: string;
    textMuted: string;
    accent: string;
    accentText: string;
    priceBg: string;
    priceText: string;
    footerBg: string;
    footerText: string;
  }
> = {
  fire: {
    bgStart: '#B91C1C',
    bgEnd: '#FB8500',
    cardBg: 'rgba(255, 251, 242, 0.96)',
    cardBorder: '#FFB703',
    textPrimary: '#FFFFFF',
    textMuted: '#FEF3C7',
    accent: '#FFB703',
    accentText: '#2B1D16',
    priceBg: '#E63946',
    priceText: '#FFFFFF',
    footerBg: '#1C1410',
    footerText: '#FFFBF2',
  },
  night: {
    bgStart: '#14110F',
    bgEnd: '#2A1D16',
    cardBg: '#231C18',
    cardBorder: '#FB8500',
    textPrimary: '#FFFBF2',
    textMuted: '#FDE68A',
    accent: '#FFB703',
    accentText: '#14110F',
    priceBg: '#FB8500',
    priceText: '#14110F',
    footerBg: '#E63946',
    footerText: '#FFFFFF',
  },
  fresh: {
    bgStart: '#FFFBF2',
    bgEnd: '#FDE8C8',
    cardBg: '#FFFFFF',
    cardBorder: '#E63946',
    textPrimary: '#2B1D16',
    textMuted: '#7C2D12',
    accent: '#E63946',
    accentText: '#FFFFFF',
    priceBg: '#FFB703',
    priceText: '#2B1D16',
    footerBg: '#2B1D16',
    footerText: '#FFFBF2',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (lines.length === maxLines - 1) {
        truncated = true;
        break;
      }
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(truncated ? `${current.replace(/[,.;:]+$/, '')}…` : current);
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderFlyerToCanvas(
  canvas: HTMLCanvasElement,
  config: FlyerConfig
): Promise<void> {
  const { width, height } = FLYER_DIMENSIONS[config.format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const p = PALETTES[config.palette];
  const isStory = config.format === 'story';
  const isPromo = config.format === 'promo';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, p.bgStart);
  grad.addColorStop(1, p.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Decorative warm radial spots
  ctx.save();
  ctx.globalAlpha = config.palette === 'fresh' ? 0.12 : 0.16;
  ctx.fillStyle = '#FFB703';
  ctx.beginPath();
  ctx.arc(width * 0.14, height * 0.12, width * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#E63946';
  ctx.beginPath();
  ctx.arc(width * 0.9, height * 0.84, width * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Subtle street-diner border frame
  ctx.strokeStyle = p.accent;
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 26, 26, width - 52, height - 52, 36);
  ctx.stroke();

  // Brand top pill + promo stamp
  const padX = 64;
  const topY = isStory ? 84 : 62;

  ctx.fillStyle = p.accent;
  drawRoundedRect(ctx, padX, topY, 340, 56, 28);
  ctx.fill();
  ctx.fillStyle = p.accentText;
  ctx.font = '700 28px "Fredoka", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`🍔 ${config.brandName.toUpperCase()}`, padX + 170, topY + 29);

  if (config.badgeText.trim()) {
    ctx.save();
    const badgeW = 300;
    const badgeX = width - padX - badgeW;
    ctx.translate(badgeX + badgeW / 2, topY + 28);
    ctx.rotate(0.05);
    ctx.fillStyle = config.palette === 'fresh' ? '#FFB703' : '#FFFFFF';
    drawRoundedRect(ctx, -badgeW / 2, -28, badgeW, 56, 28);
    ctx.fill();
    ctx.fillStyle = '#B91C1C';
    ctx.font = '700 24px "Fredoka", sans-serif';
    ctx.fillText(`🔥 ${config.badgeText.toUpperCase()}`, 0, 2);
    ctx.restore();
  }

  // Headline & Subheadline
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = p.textPrimary;
  const headlineSize = isStory ? 74 : isPromo ? 60 : 66;
  ctx.font = `700 ${headlineSize}px "Fredoka", sans-serif`;
  const headlineLines = wrapText(ctx, config.headline || '¡Antojo del Barrio!', width - padX * 2, 2);
  let cursorY = topY + (isStory ? 148 : 122);
  for (const line of headlineLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += headlineSize + 10;
  }

  ctx.fillStyle = p.textMuted;
  const subSize = isStory ? 34 : 28;
  ctx.font = `700 ${subSize}px "Nunito", sans-serif`;
  const subLines = wrapText(ctx, config.subheadline, width - padX * 2, 2);
  for (const line of subLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += subSize + 10;
  }

  // Featured Products Grid
  const selected = config.products.slice(0, 4);
  const loadedImages = await Promise.all(selected.map((prod) => loadImage(prod.image_path)));

  const footerHeight = isStory ? 200 : 148;
  const gridTop = cursorY + (isStory ? 34 : 18);
  const gridBottom = height - footerHeight - 44;
  const gridHeight = Math.max(240, gridBottom - gridTop);
  const gridWidth = width - padX * 2;
  const gap = 24;

  const cols = isStory ? (selected.length <= 2 ? 1 : 2) : selected.length === 1 ? 1 : 2;
  const rows = Math.ceil(Math.max(1, selected.length) / cols);
  const cardW = (gridWidth - gap * (cols - 1)) / cols;
  const cardH = (gridHeight - gap * (rows - 1)) / rows;

  const cardTextColor = config.palette === 'night' ? '#FFFBF2' : '#2B1D16';
  const cardSubColor = config.palette === 'night' ? '#D6C7BC' : '#6B4F43';

  selected.forEach((prod, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = padX + col * (cardW + gap);
    const y = gridTop + row * (cardH + gap);

    // Card surface
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = p.cardBg;
    drawRoundedRect(ctx, x, y, cardW, cardH, 28);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = p.cardBorder;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, x, y, cardW, cardH, 28);
    ctx.stroke();

    const img = loadedImages[idx];
    const horizontalCard = cardW > cardH * 1.35;

    const dishName = config.lang === 'en' ? prod.name_en : prod.name_es;
    const dishDesc = config.lang === 'en' ? prod.description_en : prod.description_es;
    const priceLabel = formatCOP(prod.price_cop, config.lang);

    if (horizontalCard) {
      const imgSize = Math.min(cardH - 36, cardW * 0.36);
      const imgX = x + 22;
      const imgY = y + (cardH - imgSize) / 2;
      if (img) {
        ctx.save();
        drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 22);
        ctx.clip();
        ctx.drawImage(img, imgX, imgY, imgSize, imgSize);
        ctx.restore();
      }

      const textX = imgX + imgSize + 22;
      const textMaxW = cardW - imgSize - 62;
      ctx.fillStyle = cardTextColor;
      ctx.font = `700 ${selected.length === 1 ? 42 : 25}px "Fredoka", sans-serif`;
      ctx.textAlign = 'left';
      const titleLines = wrapText(ctx, dishName, textMaxW, 2);
      let ty = y + (selected.length === 1 ? 78 : 50);
      for (const l of titleLines) {
        ctx.fillText(l, textX, ty);
        ty += selected.length === 1 ? 48 : 30;
      }

      ctx.fillStyle = cardSubColor;
      ctx.font = `600 ${selected.length === 1 ? 26 : 18}px "Nunito", sans-serif`;
      const descLines = wrapText(ctx, dishDesc, textMaxW, 2);
      for (const l of descLines) {
        ctx.fillText(l, textX, ty);
        ty += selected.length === 1 ? 34 : 23;
      }

      // Price pill
      const pillW = 200;
      const pillH = 54;
      const pillY = y + cardH - pillH - 22;
      ctx.fillStyle = p.priceBg;
      drawRoundedRect(ctx, textX, pillY, pillW, pillH, 18);
      ctx.fill();
      ctx.fillStyle = p.priceText;
      ctx.font = '700 30px "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(priceLabel, textX + pillW / 2, pillY + pillH / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    } else {
      const imgSize = Math.min(cardW - 44, cardH * 0.48);
      const imgX = x + (cardW - imgSize) / 2;
      const imgY = y + 18;
      if (img) {
        ctx.save();
        drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 22);
        ctx.clip();
        ctx.drawImage(img, imgX, imgY, imgSize, imgSize);
        ctx.restore();
      }

      const textX = x + 22;
      const textMaxW = cardW - 44;
      ctx.textAlign = 'left';
      ctx.fillStyle = cardTextColor;
      ctx.font = '700 26px "Fredoka", sans-serif';
      const titleLines = wrapText(ctx, dishName, textMaxW, 2);
      let ty = imgY + imgSize + 34;
      for (const l of titleLines) {
        ctx.fillText(l, textX, ty);
        ty += 30;
      }

      ctx.fillStyle = cardSubColor;
      ctx.font = '600 18px "Nunito", sans-serif';
      const descLines = wrapText(ctx, dishDesc, textMaxW, 2);
      for (const l of descLines) {
        ctx.fillText(l, textX, ty);
        ty += 22;
      }

      // Price pill bottom-right
      const pillW = 166;
      const pillH = 48;
      const pillX = x + cardW - pillW - 18;
      const pillY = y + cardH - pillH - 16;
      ctx.fillStyle = p.priceBg;
      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 16);
      ctx.fill();
      ctx.fillStyle = p.priceText;
      ctx.font = '700 26px "Fredoka", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(priceLabel, pillX + pillW / 2, pillY + pillH / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }
  });

  // Bottom WhatsApp & Address Banner
  const footerY = height - footerHeight - 26;
  ctx.fillStyle = p.footerBg;
  drawRoundedRect(ctx, 48, footerY, width - 96, footerHeight - 24, 28);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = p.footerText;
  ctx.font = `700 ${isStory ? 38 : 30}px "Fredoka", sans-serif`;
  const waPrefix = config.lang === 'en' ? '📲 Order on WhatsApp:' : '📲 Pedidos por WhatsApp:';
  ctx.fillText(`${waPrefix} ${config.whatsapp}`, 82, footerY + (isStory ? 72 : 54));

  ctx.font = `600 ${isStory ? 28 : 22}px "Nunito", sans-serif`;
  ctx.globalAlpha = 0.92;
  ctx.fillText(`📍 ${config.address}`, 82, footerY + (isStory ? 124 : 96));
  ctx.globalAlpha = 1;
}

export function buildWhatsappPromoCaption(config: FlyerConfig): string {
  const isEn = config.lang === 'en';
  const lines: string[] = [
    `🍔🔥 *${config.brandName.toUpperCase()}* 🔥🍟`,
    `*${config.headline}*`,
    config.subheadline,
    '',
    isEn ? '✨ *Featured Menu Today:*' : '✨ *Recomendados de Hoy:*',
  ];

  for (const prod of config.products.slice(0, 4)) {
    const name = isEn ? prod.name_en : prod.name_es;
    lines.push(`• *${name}* — ${formatCOP(prod.price_cop, config.lang, true)}`);
  }

  lines.push('');
  lines.push(
    isEn
      ? `📲 Order now via WhatsApp: ${config.whatsapp}`
      : `📲 Pide tu domicilio ya por WhatsApp: ${config.whatsapp}`
  );
  lines.push(`📍 ${config.address}`);
  lines.push(isEn ? '💳 Cash, Nequi, Daviplata & Card!' : '💳 ¡Recibimos Efectivo, Nequi, Daviplata y Tarjeta!');

  return lines.join('\n');
}
