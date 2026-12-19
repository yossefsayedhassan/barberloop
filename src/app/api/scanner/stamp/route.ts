import { after } from 'next/server';
import { dispatchQueued } from '@/lib/telegram';
import { fail, json, rpcFail, scannerGuard } from '@/lib/api';
import { StampBody } from '@/lib/schemas';

/** +1 stamp. Transaction-safe & idempotent in Postgres (public.add_stamp). */
export async function POST(req: Request) {
  const g = await scannerGuard({ limit: 30 });
  if ('res' in g) return g.res;
  const body = StampBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('invalid_request');
  const { data, error } = await g.sb.rpc('add_stamp', {
    p_card_token: body.data.token ?? null,
    p_customer_id: body.data.customerId ?? null,
    p_idempotency_key: body.data.idempotencyKey,
    p_source: body.data.token ? 'scan' : 'manual',
  });
  if (error) return rpcFail(error);
  after(() => dispatchQueued({ shopId: g.shopId }).catch((e) => console.error('[telegram dispatch]', e)));   // send right after responding
  return json({ ok: true, ...data });
}
