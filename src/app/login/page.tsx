import Link from 'next/link';
import { getI18n } from '@/lib/locale';
import { isSupabaseConfigured } from '@/lib/env';
import { telegramConfigured } from '@/lib/telegram';
import { Logo, SetupNotice } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { PhoneLogin } from './PhoneLogin';
import { TelegramLogin } from './TelegramLogin';

export const metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { locale, d } = await getI18n();
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const { next } = await searchParams;
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
  const sms = process.env.NEXT_PUBLIC_SMS_LOGIN === '1';
  const tg = telegramConfigured();
  return (
    <main className="grid min-h-dvh place-items-center bg-ink px-5">
      <div className="w-full max-w-sm animate-rise">
        <div className="mb-8 flex items-center justify-between">
          <Logo light />
          <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
        </div>
        <div className="card p-6">
          <h1 className="font-display text-2xl font-semibold">{d.login}</h1>
          {tg && <TelegramLogin next={safeNext} d={{ tgLogin: d.tgLogin, tgStep1: d.tgStep1, tgStep2: d.tgStep2, tgWaiting: d.tgWaiting,
            tgOpened: d.tgOpened, tgExpired: d.tgExpired, tgRetry: d.tgRetry, unknown: d.err_unknown }} />}
          {sms && <PhoneLogin d={{ phone: d.phone, phoneHint: d.phoneHint, sendCode: d.sendCode, code: d.code, verify: d.verify,
            codeSent: d.codeSent, changeNumber: d.changeNumber, invalidPhone: d.err_invalid_phone, unknown: d.err_unknown }} next={safeNext} />}
          {!tg && !sms && <p className="mt-4 text-sm text-ink-500">{d.tgMissing} <Link className="text-copper underline" href="/setup">/setup</Link></p>}
        </div>
      </div>
    </main>
  );
}
