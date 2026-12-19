import Link from 'next/link';
import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { isSupabaseConfigured } from '@/lib/env';
import { Logo, SetupNotice } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { NavLinks } from './NavLinks';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const { membership, profile } = await requireShop('/dashboard', ['owner', 'manager']);
  const { locale, d } = await getI18n();
  const shopName = locale === 'ar' && membership.shops.name_ar ? membership.shops.name_ar : membership.shops.name;
  const items = [
    { href: '/dashboard', label: d.overview, icon: '◎' },
    { href: '/dashboard/customers', label: d.customers, icon: '☺' },
    { href: '/dashboard/cards', label: d.cards, icon: '▦' },
    { href: '/dashboard/team', label: d.team, icon: '✂' },
    { href: '/dashboard/settings', label: d.settings, icon: '⚙' },
  ];
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[250px_1fr]">
      <aside className="no-print hidden flex-col gap-6 bg-ink p-5 text-bone md:flex">
        <Logo light />
        <div className="rounded-xl bg-ink-800 p-3">
          <div className="text-xs text-bone/50">{membership.role === 'owner' ? d.owner : d.manager}</div>
          <div className="font-medium">{shopName}</div>
          {membership.shops.status !== 'active' && <div className="chip mt-2 bg-rose/20 text-rose">{membership.shops.status}</div>}
        </div>
        <NavLinks items={items} />
        <div className="mt-auto space-y-2">
          <Link href="/scanner" className="btn-copper w-full">⌖ {d.openScanner}</Link>
          {profile?.platform_role === 'super_admin' && <Link href="/admin" className="btn w-full border border-bone/15 text-bone">{d.admin}</Link>}
          <div className="flex items-center justify-between">
            <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
            <form action="/auth/signout" method="post"><button className="btn-ghost h-9 px-3 text-sm text-bone/70 hover:bg-ink-700">{d.logout}</button></form>
          </div>
        </div>
      </aside>
      <div className="pb-24 md:pb-0">
        <header className="no-print flex items-center justify-between bg-ink px-4 py-3 text-bone md:hidden">
          <span className="font-display text-lg font-semibold">{shopName}</span>
          <div className="flex items-center gap-1">
            <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
            <Link href="/scanner" className="btn-copper h-9 px-3 text-sm">⌖</Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-ink/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <NavLinks items={items} mobile />
      </nav>
    </div>
  );
}
