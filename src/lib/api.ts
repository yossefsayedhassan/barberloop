import 'server-only';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { PIN_COOKIE, verifyPinSession } from '@/lib/pin-session';
import { rateLimit } from '@/lib/rate-limit';
import { rpcErrorCode } from '@/lib/loyalty';

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export const fail = (code: string, status = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error: code, ...extra }, status);

/** Converts a Supabase RPC error into a stable API error code + HTTP status. */
export function rpcFail(error: { message?: string; details?: string | null }) {
  const code = rpcErrorCode(error);
  const status = code === 'forbidden' ? 403 : code.endsWith('not_found') ? 404 : code === 'unknown' ? 500 : 409;
  if (code === 'unknown') console.error('[rpc]', error);
  return fail(code, status, code === 'duplicate_scan' || code === 'not_enough_stamps' ? { detail: Number(error.details) || null } : {});
}

/**
 * Guard for every scanner endpoint:
 * signed-in user → active membership in the selected shop → valid PIN session → per-user rate limit.
 */
export async function scannerGuard(opts: { requirePin?: boolean; limit?: number } = {}) {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { res: fail('not_authenticated', 401) } as const;

  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!rateLimit(`scan:${user.id}:${ip}`, opts.limit ?? 60, 60_000)) return { res: fail('rate_limited', 429) } as const;

  const jar = await cookies();
  const selected = jar.get('bl_shop')?.value;
  const { data: rows } = await sb.from('employees').select('shop_id').eq('user_id', user.id).eq('is_active', true);
  const shopId = rows?.find((r) => r.shop_id === selected)?.shop_id ?? rows?.[0]?.shop_id;
  if (!shopId) return { res: fail('forbidden', 403) } as const;

  if (opts.requirePin !== false && !(await verifyPinSession(jar.get(PIN_COOKIE)?.value, shopId, user.id))) {
    return { res: fail('pin_required', 401) } as const;
  }
  return { sb, user, shopId } as const;
}
