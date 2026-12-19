import { fail, json, rpcFail, scannerGuard } from '@/lib/api';
import { LookupBody } from '@/lib/schemas';

export async function POST(req: Request) {
  const g = await scannerGuard();
  if ('res' in g) return g.res;
  const body = LookupBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('card_not_found', 404);
  const { data, error } = await g.sb.rpc('lookup_card', { p_token: body.data.token });
  if (error) return rpcFail(error);
  return json({ ok: true, ...data });
}
