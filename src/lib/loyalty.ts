/**
 * Pure loyalty helpers shared by UI and API. The authoritative rules live in Postgres
 * (add_stamp / redeem_reward); these mirror them for instant UI feedback.
 */

export type Progress = {
  current: number;
  required: number;
  remaining: number;
  ready: boolean;
  /** 0..1, capped */
  ratio: number;
  /** stamps to render in the current cycle (surplus beyond one cycle is shown as a badge) */
  filled: number;
  surplus: number;
};

export function progress(current: number, required: number): Progress {
  const req = Math.max(1, Math.floor(required || 1));
  const cur = Math.max(0, Math.floor(current || 0));
  const filled = Math.min(cur, req);
  return {
    current: cur,
    required: req,
    remaining: Math.max(req - cur, 0),
    ready: cur >= req,
    ratio: filled / req,
    filled,
    surplus: Math.max(cur - req, 0),
  };
}

/** Result of redeeming one reward: one cycle spent, surplus kept. */
export function afterRedemption(current: number, required: number): number {
  if (current < required) throw new Error('not_enough_stamps');
  return current - required;
}

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

export function toAsciiDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (d) => {
    const i = ARABIC_INDIC.indexOf(d);
    return String(i >= 0 ? i : PERSIAN.indexOf(d));
  });
}

/** Egyptian-first phone normalisation to E.164. Returns null when invalid. Mirrors public.normalize_phone. */
export function normalizePhone(raw: string): string | null {
  let d = toAsciiDigits(raw ?? '').replace(/[^0-9+]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(d)) return d;
  d = d.replace(/\+/g, '');
  if (/^00[1-9]\d{7,14}$/.test(d)) return '+' + d.slice(2);
  if (/^01[0125]\d{8}$/.test(d)) return '+20' + d.slice(1);
  if (/^201[0125]\d{8}$/.test(d)) return '+' + d;
  if (/^1[0125]\d{8}$/.test(d)) return '+20' + d;
  return null;
}

export function maskPhone(e164: string): string {
  if (!e164 || e164.length < 8) return e164;
  return e164.slice(0, 5) + '•••' + e164.slice(-3);
}

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

/** Accepts a raw token or any URL ending in /c/<token>. */
export function parseCardToken(scanned: string): string | null {
  const s = (scanned ?? '').trim();
  const m = s.match(/\/c\/([A-Za-z0-9_-]{20,64})(?:[/?#].*)?$/);
  const tok = m ? m[1] : s;
  return TOKEN_RE.test(tok) ? tok : null;
}

/** Client-side guard against the camera reading the same card many times per second. */
export class ScanDebouncer {
  private last = new Map<string, number>();
  constructor(private windowMs = 4000, private now: () => number = () => Date.now()) {}
  accept(token: string): boolean {
    const t = this.now();
    const prev = this.last.get(token);
    if (prev !== undefined && t - prev < this.windowMs) return false;
    this.last.set(token, t);
    return true;
  }
}

/** Maps Postgres exception names raised by our RPCs to i18n keys. */
export const RPC_ERRORS = [
  'duplicate_scan', 'card_not_found', 'card_unassigned', 'card_inactive', 'card_not_available',
  'customer_exists', 'customer_not_found', 'referrer_not_found', 'not_enough_stamps', 'shop_inactive',
  'invalid_phone', 'invalid_name', 'pin_locked', 'pin_not_set', 'forbidden', 'no_active_program',
] as const;
export type RpcError = (typeof RPC_ERRORS)[number] | 'unknown';

export function rpcErrorCode(err: { message?: string } | null | undefined): RpcError {
  const msg = err?.message ?? '';
  return (RPC_ERRORS.find((c) => msg.includes(c)) ?? 'unknown') as RpcError;
}

export function slugify(name: string): string {
  const s = name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
  return s.slice(0, 40) || 'shop-' + Math.random().toString(36).slice(2, 8);
}
