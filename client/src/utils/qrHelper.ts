import QRCode from 'qrcode';

/**
 * Generates an authentic ISO/IEC 18004 QR code as a local base64 PNG data URL (100% offline, CSP-safe).
 */
export async function generateQrDataUrl(text: string, size = 240): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1C1410',
      light: '#FFFBF2',
    },
  });
}

export function buildColombianTransferQrPayload(
  nequiNumber: string,
  daviplataNumber: string,
  amountCop: number,
  reference: string
): string {
  const account = nequiNumber || daviplataNumber || '3105550199';
  return `PAGO-COLOMBIA|NEQUI:${account}|DAVIPLATA:${daviplataNumber || account}|VALOR_COP:${Math.round(
    amountCop
  )}|REF:${reference}`;
}
