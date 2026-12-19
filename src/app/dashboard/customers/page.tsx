import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { fmtDate } from '@/lib/i18n';
import { maskPhone, progress } from '@/lib/loyalty';
import { Empty, StampRow } from '@/components/ui';

export const metadata = { title: 'Customers' };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string }> }) {
  const { sb, shopId } = await requireShop('/dashboard/customers', ['owner', 'manager']);
  const { locale, d } = await getI18n();
  const { q = '', filter = 'all' } = await searchParams;
  const { data: lp } = await sb.from('loyalty_programs').select('stamps_required').eq('shop_id', shopId).eq('is_active', true).single();
  const req = lp?.stamps_required ?? 5;

  let query = sb.from('customers')
    .select('id, full_name, phone, member_code, current_stamps, total_visits, total_redemptions, last_visit_at, referred_by:referred_by_customer_id(full_name)')
    .eq('shop_id', shopId).order('last_visit_at', { ascending: false, nullsFirst: false }).limit(200);
  const safe = q.replace(/[%_,()]/g, ' ').trim();
  if (safe) query = query.or(`full_name.ilike.%${safe}%,member_code.ilike.%${safe}%,phone.like.%${safe.replace(/\D/g, '') || '~'}%`);
  if (filter === 'ready') query = query.gte('current_stamps', req);
  if (filter === 'inactive') query = query.lt('last_visit_at', new Date(Date.now() - 30 * 864e5).toISOString());
  const { data: rows } = await query;

  const filters = [['all', locale === 'ar' ? 'الكل' : 'All'], ['ready', d.rewardsReady], ['inactive', d.inactive30]] as const;
  return (
    <div className="space-y-5 animate-rise">
      <h1 className="font-display text-3xl font-semibold">{d.customers}</h1>
      <form className="flex flex-wrap gap-2">
        <input name="q" defaultValue={q} className="field max-w-sm flex-1" placeholder={d.searchPlaceholder} />
        <input type="hidden" name="filter" value={filter} />
        <button className="btn-primary">{d.search}</button>
      </form>
      <div className="flex gap-2">
        {filters.map(([k, label]) => (
          <a key={k} href={`?filter=${k}&q=${encodeURIComponent(q)}`} className={`chip px-3 py-1.5 text-sm ${filter === k ? 'bg-ink text-bone' : 'bg-white text-ink-500'}`}>{label}</a>
        ))}
      </div>
      {!rows?.length ? <Empty text={d.noData} /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>{d.customer}</th><th>{d.stamps}</th><th>{d.visits}</th><th>{d.redemptions}</th><th>{d.lastVisit}</th><th>{d.referrals}</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><div className="font-medium">{c.full_name}</div><div className="text-xs text-ink-500" dir="ltr">{maskPhone(c.phone)} · {c.member_code}</div></td>
                  <td><div className="flex items-center gap-2"><StampRow current={c.current_stamps} required={req} size="sm" />{progress(c.current_stamps, req).ready && <span className="chip bg-copper text-white">★</span>}</div></td>
                  <td className="tabular-nums">{c.total_visits}</td>
                  <td className="tabular-nums">{c.total_redemptions}</td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(locale, c.last_visit_at)}</td>
                  <td className="text-ink-500">{(c.referred_by as unknown as { full_name: string } | null)?.full_name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
