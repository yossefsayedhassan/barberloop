import { after } from 'next/server';
import { dispatchQueued } from '@/lib/telegram';
import { fail, json, rpcFail, scannerGuard } from '@/lib/api';
import { RedeemBody } from '@/lib/schemas';

/** Redeem the free service. One redemption per cycle is enforced by a unique constraint. */
export async function POST(req: Request) {
  const g = await scannerGuard({ limit: 20 });
  if ('res' in g) return g.res;
  const body = RedeemBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('invalid_request');
  const { data, error } = await g.sb.rpc('redeem_reward', { p_customer_id: body.data.customerId, p_idempotency_key: body.data.idempotencyKey });
  if (error) return rpcFail(error);
  after(() => dispatchQueued({ shopId: g.shopId }).catch((e) => console.error('[telegram dispatch]', e)));   // send right after responding
  return json({ ok: true, ...data });
}
