import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { fmtNumber } from '@/lib/i18n';
import { Bars, Empty, Stat } from '@/components/ui';

export const metadata = { title: 'Overview' };

type Stats = {
  total_customers: number; today_visits: number; total_stamps: number; total_redemptions: number; rewards_ready: number;
  active_cards: number; unassigned_cards: number; inactive_30d: number; qualified_referrals: number;
  series: { day: string; visits: number }[]; top_referrers: { full_name: string; qualified: number }[];
};

export default async function Overview() {
  const { sb, shopId } = await requireShop('/dashboard', ['owner', 'manager']);
  const { locale, d } = await getI18n();
  const { data } = await sb.rpc('shop_dashboard_stats', { p_shop: shopId });
  const s = data as Stats;
  const n = (v: number) => fmtNumber(locale, v ?? 0);
  return (
    <div className="space-y-6 animate-rise">
      <h1 className="font-display text-3xl font-semibold">{d.overview}</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={d.todayVisits} value={n(s.today_visits)} tone="copper" />
        <Stat label={d.totalCustomers} value={n(s.total_customers)} />
        <Stat label={d.totalStamps} value={n(s.total_stamps)} />
        <Stat label={d.redemptions} value={n(s.total_redemptions)} tone="mint" />
        <Stat label={d.rewardsReady} value={n(s.rewards_ready)} tone="copper" />
        <Stat label={d.inactive30} value={n(s.inactive_30d)} />
        <Stat label={d.activeCards} value={n(s.active_cards)} />
        <Stat label={d.unassignedCards} value={n(s.unassigned_cards)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2"><Bars data={s.series} label={d.last14} /></div>
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between text-sm font-medium text-ink-500">
            <span>{d.topReferrers}</span><span className="chip bg-copper-100 text-copper-600">{n(s.qualified_referrals)}</span>
          </div>
          {s.top_referrers.length === 0 ? <Empty text={d.noData} /> : (
            <ol className="space-y-2">
              {s.top_referrers.map((r, i) => (
                <li key={r.full_name} className="flex items-center justify-between">
                  <span><span className="me-2 text-ink-300">{i + 1}</span>{r.full_name}</span>
                  <span className="font-semibold tabular-nums">{n(r.qualified)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
