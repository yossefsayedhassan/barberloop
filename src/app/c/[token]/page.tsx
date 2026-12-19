import { createClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from '@/lib/env';
import { getI18n } from '@/lib/locale';
import { fmtDate, type Locale } from '@/lib/i18n';
import { progress } from '@/lib/loyalty';
import { Logo, SetupNotice, StampRow } from '@/components/ui';
import { botLink } from '@/lib/telegram';
import { LangSwitch } from '@/components/LangSwitch';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My loyalty card', robots: { index: false } };

type PublicCard = {
  status: 'active' | 'unassigned' | 'replaced' | 'deactivated' | 'not_found';
  shop?: { name: string; name_ar: string | null; logo_url: string | null; brand_color: string; phone?: string | null };
  customer?: { first_name: string; member_code: string; current_stamps: number; total_visits: number; total_redemptions: number; telegram_linked?: boolean };
  program?: { stamps_required: number; referral_bonus_stamps: number; reward_name: string | null; reward_name_ar: string | null };
  visits?: { at: string; stamps: number; source: string }[];
  referrals_qualified?: number;
};

/** Public, no-login customer page opened by scanning the physical card with any phone camera. */
export default async function CustomerCard({ params }: { params: Promise<{ token: string }> }) {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const { token } = await params;
  const { locale, d } = await getI18n();
  const sb = createClient(env.supabaseUrl, env.supabaseAnonKey, { auth: { persistSession: false } });
  const { data } = await sb.rpc('get_public_card', { p_token: token });
  const card = (data ?? { status: 'not_found' }) as PublicCard;
  const shopName = card.shop ? (locale === 'ar' && card.shop.name_ar ? card.shop.name_ar : card.shop.name) : '';
  const color = card.shop?.brand_color ?? '#C8743A';

  return (
    <main className="min-h-dvh bg-ink pb-10 text-ink" style={{ ['--brand' as string]: color }}>
      <header className="flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),16px)] pb-4">
        <div className="flex items-center gap-3 text-bone">
          {card.shop?.logo_url
            ? <img src={card.shop.logo_url} alt="" className="h-10 w-10 rounded-xl object-cover" />
            : <span className="grid h-10 w-10 place-items-center rounded-xl font-display text-lg font-semibold text-white" style={{ background: color }}>{shopName.slice(0, 1) || 'B'}</span>}
          <span className="font-display text-lg font-semibold">{shopName || 'BarberLoop'}</span>
        </div>
        <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
      </header>

      <div className="mx-auto max-w-md px-4">
        {card.status !== 'active' || !card.customer || !card.program ? (
          <div className="rounded-[1.6rem] bg-bone p-8 text-center">
            <p className="text-lg">{card.status === 'unassigned' ? d.cardUnassigned : card.status === 'not_found' ? d.notFound : d.cardInactive}</p>
          </div>
        ) : (
          <Active card={card as Required<PublicCard>} locale={locale} d={d} color={color}
            tgUrl={card.customer.telegram_linked ? null : await botLink(`c_${token}`)} />
        )}
        <div className="mt-8 flex justify-center opacity-60"><Logo light className="text-sm" /></div>
      </div>
    </main>
  );
}

function Active({ card, locale, d, color, tgUrl }: { card: Required<PublicCard>; locale: Locale; d: Awaited<ReturnType<typeof getI18n>>['d']; color: string; tgUrl: string | null }) {
  const p = progress(card.customer.current_stamps, card.program.stamps_required);
  const reward = (locale === 'ar' ? card.program.reward_name_ar : card.program.reward_name) ?? card.program.reward_name ?? '';
  return (
    <>
      <section className="relative overflow-hidden rounded-[1.6rem] bg-bone p-6 shadow-lift animate-rise">
        <div className="absolute -end-16 -top-16 h-48 w-48 rounded-full opacity-15" style={{ background: color }} />
        <div className="eyebrow">{d.yourCard}</div>
        <h1 className="mt-1 font-display text-3xl font-semibold">{card.customer.first_name}</h1>
        <div className="mt-6"><StampRow current={p.current} required={p.required} size="lg" /></div>
        <div className="mt-5 h-2 overflow-hidden rounded-full bg-ink/10">
          <div className="h-full rounded-full transition-all" style={{ width: `${p.ratio * 100}%`, background: color }} />
        </div>
        <div className="mt-3 flex items-baseline justify-between text-sm">
          <span className="font-semibold">{d.stampsOf(p.current, p.required)}</span>
          <span className="text-ink-500">{reward}</span>
        </div>
        <p className={`mt-4 rounded-xl p-3 text-sm ${p.ready ? 'font-semibold text-white' : 'bg-ink/5 text-ink-500'}`} style={p.ready ? { background: color } : undefined}>
          {p.ready ? d.freeReady : d.remaining(p.remaining)}
        </p>
      </section>

      {card.customer.telegram_linked ? (
        <p className="mt-4 rounded-2xl bg-[#229ED9]/15 p-4 text-center text-sm font-medium text-[#8fd3f4]">✈︎ {d.tgConnected}</p>
      ) : tgUrl ? (
        <a href={tgUrl} className="mt-4 flex flex-col items-center gap-1 rounded-2xl bg-[#229ED9] p-4 text-center text-white shadow-lift">
          <span className="font-semibold">✈︎ {d.tgConnect}</span>
          <span className="text-xs opacity-80">{d.tgConnectHint}</span>
        </a>
      ) : null}

      <section className="mt-4 rounded-[1.6rem] bg-bone p-6">
        <h2 className="font-semibold">{d.referTitle}</h2>
        <p className="mt-2 text-sm text-ink-500">{d.referBody(card.program.referral_bonus_stamps, card.customer.member_code)}</p>
        <div className="mt-3 flex items-center justify-between">
          <span className="rounded-lg bg-ink px-3 py-1.5 font-mono text-lg tracking-widest text-bone" dir="ltr">{card.customer.member_code}</span>
          <span className="text-sm text-ink-500">✓ {card.referrals_qualified}</span>
        </div>
      </section>

      <section className="mt-4 rounded-[1.6rem] bg-bone p-6">
        <h2 className="font-semibold">{d.history}</h2>
        <ul className="mt-3 divide-y divide-ink/5">
          {card.visits.length === 0 && <li className="py-3 text-sm text-ink-500">{d.noData}</li>}
          {card.visits.map((v, i) => (
            <li key={i} className="flex items-center justify-between py-3 text-sm">
              <span>{v.source === 'referral_bonus' ? d.bonus : d.visit}</span>
              <span className="text-ink-500">{fmtDate(locale, v.at)} · +{v.stamps}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
