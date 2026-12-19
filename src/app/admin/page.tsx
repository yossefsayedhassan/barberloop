import Link from 'next/link';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { isSupabaseConfigured } from '@/lib/env';
import { fmtDate, fmtEGP, fmtNumber } from '@/lib/i18n';
import { Logo, SetupNotice, Stat } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';

export const metadata = { title: 'Platform admin' };
export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const ctx = await requireUser('/admin');
  if (ctx.profile?.platform_role !== 'super_admin') redirect('/dashboard');
  return ctx;
}

async function setStatus(f: FormData) {
  'use server';
  const { sb } = await requireAdmin();
  const status = z.enum(['active', 'inactive', 'suspended']).parse(f.get('status'));
  await sb.rpc('admin_set_shop_status', { p_shop: String(f.get('id')), p_status: status });
  revalidatePath('/admin');
}

async function savePlan(f: FormData) {
  'use server';
  const { sb } = await requireAdmin();
  const p = z.object({ id: z.string().uuid(), price_egp: z.coerce.number().min(0), setup_fee_egp: z.coerce.number().min(0), max_employees: z.coerce.number().int().min(1) })
    .parse(Object.fromEntries(f));
  await sb.from('plans').update({ price_egp: p.price_egp, setup_fee_egp: p.setup_fee_egp, max_employees: p.max_employees }).eq('id', p.id);
  revalidatePath('/admin');
}

async function markPaid(f: FormData) {
  'use server';
  const { sb } = await requireAdmin();
  const ref = String(f.get('ref') ?? '').slice(0, 60) || null;
  const end = new Date(Date.now() + 30 * 864e5).toISOString();
  await sb.from('subscriptions').update({ status: 'active', current_period_start: new Date().toISOString(), current_period_end: end, last_payment_ref: ref })
    .eq('id', String(f.get('id')));
  revalidatePath('/admin');
}

export default async function AdminPage() {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const { sb } = await requireAdmin();
  const { locale, d } = await getI18n();
  const [{ data: stats }, { data: shops }, { data: plans }] = await Promise.all([
    sb.rpc('platform_stats'),
    sb.from('shops').select('id, name, slug, city, status, created_at, subscriptions(id, status, amount_egp, current_period_end, plans(name))').order('created_at', { ascending: false }),
    sb.from('plans').select('*').order('price_egp'),
  ]);
  const s = stats as Record<string, number>;
  const n = (v: number) => fmtNumber(locale, v ?? 0);

  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between bg-ink px-5 py-4 text-bone">
        <div className="flex items-center gap-3"><Logo light /><span className="chip bg-copper text-white">{d.admin}</span></div>
        <div className="flex items-center gap-2">
          <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
          <Link href="/dashboard" className="btn-ghost h-9 px-3 text-sm text-bone hover:bg-ink-700">{d.overview}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-8 p-4 md:p-8 animate-rise">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={d.totalShops} value={n(s.total_shops)} />
          <Stat label={d.activeShops} value={n(s.active_shops)} tone="mint" />
          <Stat label={d.inactiveShops} value={n(s.inactive_shops)} />
          <Stat label={d.mrr} value={fmtEGP(locale, s.mrr_egp)} tone="copper" />
          <Stat label={d.totalCustomers} value={n(s.total_customers)} />
          <Stat label={d.totalScans} value={n(s.total_scans)} />
          <Stat label={d.redemptions} value={n(s.total_redemptions)} />
          <Stat label="Telegram 30d" value={n(s.messages_sent_30d)} />
        </div>

        <section>
          <h2 className="mb-3 font-display text-2xl font-semibold">{d.shops}</h2>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>{d.shopName}</th><th>{d.status}</th><th>{d.subscription}</th><th>{d.renews}</th><th>{d.actions}</th></tr></thead>
              <tbody>
                {(shops ?? []).map((shop) => {
                  const sub = (shop.subscriptions as unknown as { id: string; status: string; amount_egp: number; current_period_end: string; plans: { name: string } }[])
                    .find((x) => x.status !== 'canceled');
                  return (
                    <tr key={shop.id}>
                      <td><div className="font-medium">{shop.name}</div><div className="text-xs text-ink-500">{shop.slug} · {shop.city ?? '—'}</div></td>
                      <td><span className={`chip ${shop.status === 'active' ? 'bg-mint-100 text-mint' : 'bg-rose-100 text-rose'}`}>{shop.status}</span></td>
                      <td>{sub ? `${sub.plans?.name} · ${sub.status} · ${fmtEGP(locale, Number(sub.amount_egp))}` : '—'}</td>
                      <td className="text-ink-500">{fmtDate(locale, sub?.current_period_end)}</td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <form action={setStatus}>
                            <input type="hidden" name="id" value={shop.id} />
                            <input type="hidden" name="status" value={shop.status === 'active' ? 'suspended' : 'active'} />
                            <button className={`btn h-8 px-3 text-xs ${shop.status === 'active' ? 'bg-rose-100 text-rose' : 'bg-mint-100 text-mint'}`}>
                              {shop.status === 'active' ? d.suspend : d.activate}
                            </button>
                          </form>
                          {sub && (
                            <form action={markPaid} className="flex gap-1">
                              <input type="hidden" name="id" value={sub.id} />
                              <input name="ref" placeholder="InstaPay ref" className="field h-8 w-28 px-2 text-xs" />
                              <button className="btn-outline h-8 px-2 text-xs">✓ paid</button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="mb-3 font-display text-2xl font-semibold">{d.plans}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {(plans ?? []).map((p) => (
              <form key={p.id} action={savePlan} className="card space-y-3 p-5">
                <input type="hidden" name="id" value={p.id} />
                <div className="font-semibold">{locale === 'ar' ? p.name_ar : p.name} <span className="text-xs text-ink-500">({p.code})</span></div>
                <div className="grid grid-cols-3 gap-2">
                  <div><label className="label">{d.price}</label><input name="price_egp" type="number" step="1" defaultValue={p.price_egp} className="field" /></div>
                  <div><label className="label">{d.setupFee}</label><input name="setup_fee_egp" type="number" step="1" defaultValue={p.setup_fee_egp} className="field" /></div>
                  <div><label className="label">{d.team}</label><input name="max_employees" type="number" defaultValue={p.max_employees} className="field" /></div>
                </div>
                <button className="btn-primary h-10">{d.save}</button>
              </form>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
