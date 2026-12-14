import { formatCOP, type BusinessSettings, type Language, type Order } from '@sabor/shared';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function asciiSafe(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function padLine(left: string, right: string, width = 32): string {
  const l = asciiSafe(left);
  const r = asciiSafe(right);
  const spaces = Math.max(1, width - l.length - r.length);
  return `${l.slice(0, Math.max(1, width - r.length - 1))}${' '.repeat(spaces)}${r}`;
}

/**
 * Generates an authentic ESC/POS binary receipt payload for 58mm/80mm thermal printers.
 */
export function buildEscPosReceiptBytes(
  order: Order,
  settings: BusinessSettings | null,
  lang: Language = 'es',
  cols = 32
): Uint8Array {
  const bytes: number[] = [];
  const pushText = (str: string) => {
    for (const ch of asciiSafe(str)) {
      bytes.push(ch.charCodeAt(0));
    }
    bytes.push(LF);
  };
  const sep = '-'.repeat(cols);

  // Initialize printer
  bytes.push(ESC, 0x40);
  // Center align + Bold
  bytes.push(ESC, 0x61, 0x01, ESC, 0x45, 0x01);
  pushText((lang === 'en' ? settings?.brand_name_en : settings?.brand_name_es) || 'SABOR DE BARRIO');
  bytes.push(ESC, 0x45, 0x00);

  if (settings?.legal_name) pushText(settings.legal_name);
  if (settings?.nit) pushText(`NIT: ${settings.nit}`);
  if (settings?.address) pushText(settings.address.slice(0, cols));
  if (settings?.dian_resolution) pushText(settings.dian_resolution.slice(0, cols));

  // Left align
  bytes.push(ESC, 0x61, 0x00);
  pushText(sep);
  pushText(`TICKET: ${order.order_number}`);
  pushText(`FECHA:  ${new Date(order.created_at).toLocaleString('es-CO')}`);
  pushText(`CLIENTE: ${order.customer_name}`);
  if (order.customer_phone) pushText(`TEL: ${order.customer_phone}`);
  if (order.delivery_address) pushText(`DIR: ${order.delivery_address}`);
  if (order.delivery_neighborhood) pushText(`BARRIO: ${order.delivery_neighborhood}`);
  pushText(`TIPO: ${order.order_type} | PAGO: ${order.payment_method}`);
  pushText(sep);

  for (const item of order.items) {
    const name = lang === 'en' ? item.product_name_en : item.product_name_es;
    pushText(padLine(`${item.quantity}x ${name}`, formatCOP(item.line_total_cop, lang), cols));
    for (const mod of item.modifiers) {
      pushText(`   + ${lang === 'en' ? mod.label_en : mod.label_es}`);
    }
    if (item.notes) {
      pushText(`   Nota: ${item.notes}`);
    }
  }

  pushText(sep);
  pushText(padLine('Subtotal', formatCOP(order.subtotal_cop, lang), cols));
  if (order.discount_cop > 0) {
    pushText(padLine('Descuento', `-${formatCOP(order.discount_cop, lang)}`, cols));
  }
  if (order.delivery_fee_cop && order.delivery_fee_cop > 0) {
    pushText(padLine('Domicilio', formatCOP(order.delivery_fee_cop, lang), cols));
  }

  bytes.push(ESC, 0x45, 0x01);
  pushText(padLine('TOTAL COP', formatCOP(order.total_cop, lang), cols));
  bytes.push(ESC, 0x45, 0x00);

  if (order.payment_method === 'CASH') {
    pushText(padLine('Recibido', formatCOP(order.amount_paid_cop, lang), cols));
    pushText(padLine('Cambio', formatCOP(order.change_cop, lang), cols));
  }

  pushText(sep);
  bytes.push(ESC, 0x61, 0x01);
  if (order.dian_cuds) {
    pushText('DOC EQUIVALENTE POS (DIAN)');
    pushText(`CUDS: ${order.dian_cuds}`);
  }
  pushText(order.sync_state === 'PENDING' ? '[EMITIDO OFFLINE]' : '[VERIFICADO ONLINE]');
  pushText('Gracias por su compra!');
  bytes.push(LF, LF, LF);
  // Partial paper cut (GS V 1)
  bytes.push(GS, 0x56, 0x01);

  return new Uint8Array(bytes);
}

/**
 * Attempts direct USB/Bluetooth thermal print via Web Serial API; returns false if browser unsupported.
 */
export async function printEscPosViaWebSerial(data: Uint8Array): Promise<boolean> {
  const nav = navigator as Navigator & {
    serial?: {
      requestPort: () => Promise<{
        open: (opts: { baudRate: number }) => Promise<void>;
        writable: WritableStream<Uint8Array> | null;
        close: () => Promise<void>;
      }>;
    };
  };

  if (!nav.serial) {
    return false;
  }

  const port = await nav.serial.requestPort();
  await port.open({ baudRate: 9600 });
  const writer = port.writable?.getWriter();
  if (writer) {
    await writer.write(data);
    writer.releaseLock();
  }
  await port.close();
  return true;
}
