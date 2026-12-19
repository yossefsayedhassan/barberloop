import 'server-only';
import QRCode from 'qrcode';
import { env } from '@/lib/env';

export const cardUrl = (token: string) => `${env.appUrl.replace(/\/$/, '')}/c/${token}`;

/** Crisp vector QR for print (error correction M survives scuffed PVC/matte cards). */
export function qrSvg(token: string) {
  return QRCode.toString(cardUrl(token), { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#14130F', light: '#0000' } });
}
