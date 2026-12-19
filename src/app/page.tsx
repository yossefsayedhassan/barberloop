import Link from 'next/link';
import { getI18n } from '@/lib/locale';
import { Logo, StampRow } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';

export default async function Home() {
  const { locale, d } = await getI18n();
  const ar = locale === 'ar';
  return (
    <main className="min-h-dvh bg-ink text-bone">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo light />
        <div className="flex items-center gap-2">
          <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
          <Link href="/login" className="btn h-9 bg-bone px-4 text-sm text-ink">{d.login}</Link>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 md:grid-cols-2">
        <div className="animate-rise">
          <p className="eyebrow text-copper-300">{ar ? 'لمحلات الحلاقة والصالونات في مصر' : 'For barbershops & salons in Egypt'}</p>
          <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.05] md:text-6xl">{d.tagline}</h1>
          <p className="mt-5 max-w-md text-lg text-bone/70">
            {ar
              ? 'كارت QR مطبوع، ماسح من موبايل الحلاق، ورسائل تيليجرام مجانية ترجّع العميل كل 30 يوم. بدون تطبيق للعميل.'
              : 'A printed QR card, a scanner on the barber’s phone, and free Telegram messages that bring clients back every 30 days. No app for the client.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login?next=/onboarding" className="btn-copper h-12 px-6">{d.createShop}</Link>
            <Link href="/scanner" className="btn h-12 border border-bone/20 px-6 text-bone hover:bg-ink-700">{d.openScanner}</Link>
            <a href="/demo" className="btn h-12 px-6 text-bone/80 underline-offset-4 hover:underline">{ar ? 'جرّب الديمو' : 'Try the demo'}</a>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-sm">
          <div className="absolute -inset-6 rounded-[2rem] bg-copper/20 blur-3xl" />
          <div className="relative rotate-[-4deg] rounded-[1.4rem] bg-bone p-6 text-ink shadow-lift">
            <div className="flex items-center justify-between">
              <span className="font-display text-lg font-semibold">Cut Lab</span>
              <span className="chip bg-ink text-bone">BL-00042</span>
            </div>
            <div className="mt-8"><StampRow current={3} required={5} size="lg" /></div>
            <div className="mt-6 text-sm text-ink-500">{d.remaining(2)}</div>
          </div>
        </div>
      </section>
    </main>
  );
}
