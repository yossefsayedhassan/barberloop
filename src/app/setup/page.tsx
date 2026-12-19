import { createClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from '@/lib/env';
import { botInfo, telegramConfigured, tg } from '@/lib/telegram';
import { Logo } from '@/components/ui';
import { CopySql, ConnectTelegram } from './SetupButtons';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Setup', robots: { index: false } };

type Check = { ok: boolean | null; label: string; labelAr: string; detail?: string };

/** Phone-friendly setup checklist. Shows only yes/no status — never any secret value. */
export default async function Setup() {
  const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let dbOk: boolean | null = null;
  let hasAdmin = false;
  if (isSupabaseConfigured() && svc) {
    const db = createClient(env.supabaseUrl, svc, { auth: { persistSession: false } });
    const { count, error } = await db.from('plans').select('id', { count: 'exact', head: true });
    dbOk = !error && (count ?? 0) > 0;
    if (dbOk) {
      const { count: a } = await db.from('users').select('id', { count: 'exact', head: true }).eq('platform_role', 'super_admin');
      hasAdmin = (a ?? 0) > 0;
    }
  }
  const bot = telegramConfigured() ? await botInfo() : null;
  let hook: string | null = null;
  if (bot) {
    const w = await tg<{ url: string }>('getWebhookInfo');
    hook = w.result?.url ?? null;
  }
  const want = `${env.appUrl.replace(/\/$/, '')}/api/telegram/webhook`;

  const checks: Check[] = [
    { ok: isSupabaseConfigured() && !!svc, label: 'Supabase keys added to Vercel', labelAr: 'مفاتيح Supabase مضافة في Vercel' },
    { ok: dbOk, label: 'Database tables created (SQL run)', labelAr: 'جداول قاعدة البيانات اتعملت (تم تشغيل SQL)' },
    { ok: telegramConfigured() && !!bot, label: 'Telegram bot token valid', labelAr: 'توكن بوت تيليجرام صحيح', detail: bot ? '@' + bot.username : undefined },
    { ok: bot ? hook === want : null, label: 'Telegram bot connected to this site', labelAr: 'البوت متوصل بالموقع' },
    { ok: env.appUrl.startsWith('https://'), label: 'Public https address', labelAr: 'عنوان https عام', detail: env.appUrl },
    { ok: dbOk ? hasAdmin : null, label: 'Platform admin signed in once', labelAr: 'مدير المنصة سجّل دخول مرة' },
  ];
  const done = checks.every((c) => c.ok);

  return (
    <main className="min-h-dvh bg-ink px-4 py-8 text-bone">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between"><Logo light /><a href="/demo" className="btn h-9 border border-bone/20 px-3 text-sm text-bone">Demo</a></div>
        <h1 className="font-display text-3xl font-semibold">Setup · الإعداد</h1>
        <ul className="card divide-y divide-ink/5 text-ink">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-3 p-4">
              <span className={`mt-0.5 grid h-6 w-6 flex-none place-items-center rounded-full text-sm ${c.ok ? 'bg-mint text-white' : c.ok === false ? 'bg-rose text-white' : 'bg-bone-200 text-ink-500'}`}>
                {c.ok ? '✓' : c.ok === false ? '✕' : '…'}
              </span>
              <span className="flex-1"><span className="block font-medium">{c.label}</span><span className="block text-sm text-ink-500" dir="rtl">{c.labelAr}</span>
                {c.detail && <span className="block text-xs text-ink-300" dir="ltr">{c.detail}</span>}</span>
            </li>
          ))}
        </ul>
        {done && <a href="/dashboard" className="btn-copper w-full">Open BarberLoop · افتح التطبيق</a>}

        <Step n={1} title="Create the free database (Supabase)" ar="اعمل قاعدة بيانات مجانية (Supabase)">
          <li>supabase.com → Start your project → New project (Region: <b>Frankfurt</b>).</li>
          <li>SQL Editor → New query → tap <b>Copy SQL</b> below → paste → <b>Run</b>.</li>
          <li>Project Settings → API keys: copy <b>Project URL</b>, <b>anon</b> key and <b>service_role</b> key.</li>
          <div className="pt-2"><CopySql /></div>
        </Step>
        <Step n={2} title="Create your Telegram bot (free, 1 minute)" ar="اعمل بوت تيليجرام (مجاني، دقيقة واحدة)">
          <li>Open <a className="underline" href="https://t.me/BotFather">t.me/BotFather</a> → <b>/newbot</b> → name: your brand → username ending in <b>bot</b>.</li>
          <li>Copy the token BotFather sends (looks like <code>123456:ABC…</code>).</li>
        </Step>
        <Step n={3} title="Add the keys in Vercel, then Redeploy" ar="ضيف المفاتيح في Vercel وبعدين Redeploy">
          <li>vercel.com → your project → Settings → Environment Variables. Add:</li>
          <li><code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, <code>SUPABASE_SERVICE_ROLE_KEY</code>, <code>TELEGRAM_BOT_TOKEN</code>, <code>SUPER_ADMIN_PHONE</code> (your number, e.g. 01001234567).</li>
          <li>Deployments → ⋯ on the latest → <b>Redeploy</b>. Come back to this page.</li>
        </Step>
        <Step n={4} title="Connect the bot to this site" ar="اربط البوت بالموقع">
          <li>Tap the button (safe to tap again any time):</li>
          <div className="pt-2"><ConnectTelegram /></div>
        </Step>
        <Step n={5} title="Sign in and create your shop" ar="سجّل دخول واعمل محلك">
          <li><a className="underline" href="/login?next=/onboarding">/login</a> → Continue with Telegram → share your number → create the shop → set the scanner PIN → generate & print cards.</li>
        </Step>
      </div>
    </main>
  );
}

function Step({ n, title, ar, children }: { n: number; title: string; ar: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl2 bg-ink-800 p-5">
      <div className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-full bg-copper font-semibold">{n}</span>
        <div><h2 className="font-semibold">{title}</h2><p className="text-sm text-bone/60" dir="rtl">{ar}</p></div></div>
      <ul className="mt-3 space-y-2 text-sm text-bone/80">{children}</ul>
    </section>
  );
}
