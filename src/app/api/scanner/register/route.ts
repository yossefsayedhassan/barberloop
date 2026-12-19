import { fail, json, rpcFail, scannerGuard } from '@/lib/api';
import { RegisterBody } from '@/lib/schemas';
import { normalizePhone } from '@/lib/loyalty';

export async function POST(req: Request) {
  const g = await scannerGuard({ limit: 20 });
  if ('res' in g) return g.res;
  const body = RegisterBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('invalid_name');
  const phone = normalizePhone(body.data.phone);
  if (!phone) return fail('invalid_phone');
  const { data, error } = await g.sb.rpc('register_customer', {
    p_shop: g.shopId, p_full_name: body.data.fullName, p_phone: phone,
    p_card_token: body.data.cardToken || null, p_referrer: body.data.referrer || null, p_notify_opt_in: body.data.notifyOptIn,
  });
  if (error) return rpcFail(error);
  return json({ ok: true, customer: data });
}
