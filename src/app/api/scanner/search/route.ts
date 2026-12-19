import { fail, json, scannerGuard } from '@/lib/api';
import { SearchQuery } from '@/lib/schemas';
import { normalizePhone, toAsciiDigits } from '@/lib/loyalty';

/** Manual fallback when the camera is unavailable: name, phone, member code or card serial. */
export async function GET(req: Request) {
  const g = await scannerGuard();
  if ('res' in g) return g.res;
  const q = SearchQuery.safeParse(toAsciiDigits(new URL(req.url).searchParams.get('q') ?? ''));
  if (!q.success) return json({ ok: true, results: [] });
  const term = q.data;
  const safe = term.replace(/[%_,()]/g, ' ');
  const phone = normalizePhone(term);
  const upper = term.toUpperCase();

  let query = g.sb.from('customers')
    .select('id, full_name, phone, member_code, current_stamps, total_visits, last_visit_at')
    .eq('shop_id', g.shopId).limit(10);
  const ors = [`full_name.ilike.%${safe}%`, `member_code.eq.${upper.replace(/[^A-Z0-9]/g, '')}`];
  if (phone) ors.push(`phone.eq.${phone}`);
  else if (/^\d{4,}$/.test(term)) ors.push(`phone.like.%${term}`);
  query = query.or(ors.join(','));
  const { data, error } = await query;
  if (error) return fail('unknown', 500);

  let results = data ?? [];
  if (/^BL-?\d+$/i.test(term)) {
    const serial = upper.startsWith('BL-') ? upper : upper.replace('BL', 'BL-');
    const { data: card } = await g.sb.from('cards').select('customer_id, customers(id, full_name, phone, member_code, current_stamps, total_visits, last_visit_at)')
      .eq('shop_id', g.shopId).eq('serial', serial).maybeSingle();
    const c = card?.customers as unknown as (typeof results)[number] | null;
    if (c && !results.some((r) => r.id === c.id)) results = [c, ...results];
  }
  const { data: lp } = await g.sb.from('loyalty_programs').select('stamps_required').eq('shop_id', g.shopId).eq('is_active', true).maybeSingle();
  return json({ ok: true, results, stamps_required: lp?.stamps_required ?? 5 });
}
