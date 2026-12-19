import { cookies } from 'next/headers';
import { fail, json, rpcFail, scannerGuard } from '@/lib/api';
import { PinBody } from '@/lib/schemas';
import { PIN_COOKIE, signPinSession } from '@/lib/pin-session';

export async function POST(req: Request) {
  const g = await scannerGuard({ requirePin: false, limit: 10 });
  if ('res' in g) return g.res;
  const body = PinBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('invalid_pin');
  const { data, error } = await g.sb.rpc('verify_scanner_pin', { p_shop: g.shopId, p_pin: body.data.pin });
  if (error) return rpcFail(error);
  if (!data) return fail('pin_wrong', 401);
  const hours = Number(process.env.PIN_SESSION_HOURS ?? 12);
  (await cookies()).set(PIN_COOKIE, await signPinSession(g.shopId, g.user.id, hours), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: hours * 3600,
  });
  return json({ ok: true });
}

export async function DELETE() {
  (await cookies()).delete(PIN_COOKIE);
  return json({ ok: true });
}
