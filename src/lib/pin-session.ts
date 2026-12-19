/**
 * Signed, httpOnly cookie proving that this device entered the shop's 4-digit scanner PIN.
 * Format: base64url(shopId.userId.expiresAt).hmac — HMAC-SHA256 with PIN_SESSION_SECRET (Web Crypto, edge-safe).
 */
export const PIN_COOKIE = 'bl_pin';

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  Buffer.from(buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString('base64url');

async function hmac(data: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

/** PIN_SESSION_SECRET, or a value derived from the service-role key so a phone-only setup needs one env var less. */
function secret() {
  const s = process.env.PIN_SESSION_SECRET;
  if (s && s.length >= 16) return s;
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && base.length >= 16) return 'derived:' + base;
  throw new Error('PIN_SESSION_SECRET or SUPABASE_SERVICE_ROLE_KEY must be set');
}

export async function signPinSession(shopId: string, userId: string, hours = Number(process.env.PIN_SESSION_HOURS ?? 12), now = Date.now()) {
  const payload = `${shopId}.${userId}.${now + hours * 3600_000}`;
  return `${Buffer.from(payload).toString('base64url')}.${await hmac(payload, secret())}`;
}

export async function verifyPinSession(cookie: string | undefined, shopId: string, userId: string, now = Date.now()) {
  if (!cookie) return false;
  const [p, sig] = cookie.split('.');
  if (!p || !sig) return false;
  const payload = Buffer.from(p, 'base64url').toString();
  const expected = await hmac(payload, secret());
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return false;
  const [s, u, exp] = payload.split('.');
  return s === shopId && u === userId && Number(exp) > now;
}
