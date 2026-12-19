import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { fmtDate, fmtEGP } from '@/lib/i18n';
import { saveLoyalty, savePin, saveShop, saveNotifications } from '../actions';
import { telegramConfigured } from '@/lib/telegram';

export const metadata = { title: 'Settings' };

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; welcome?: string }> }) {
  const { sb, shopId, membership } = await requireShop('/dashboard/settings', ['owner', 'manager']);
  const { locale, d } = await getI18n();
  const sp = await searchParams;
  const [{ data: shop }, { data: st }, { data: lp }, { data: sub }, { data: wa }] = await Promise.all([
    sb.from('shops').select('name, name_ar, logo_url, phone, city').eq('id', shopId).single(),
    sb.from('shop_settings').select('*').eq('shop_id', shopId).single(),
    sb.from('loyalty_programs').select('stamps_required, referral_bonus_stamps, duplicate_window_seconds, rewards(name, name_ar)').eq('shop_id', shopId).eq('is_active', true).single(),
    sb.from('subscriptions').select('status, amount_egp, current_period_end, plans(name, name_ar)').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    sb.from('telegram_messages').select('id, trigger, chat_id, status, error, created_at').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(15),
  ]);
  const reward = lp?.rewards as unknown as { name: string; name_ar: string | null } | null;
  const plan = sub?.plans as unknown as { name: string; name_ar: string } | null;
  const isOwner = membership.role === 'owner';

  return (
    <div className="space-y-6 animate-rise">
      <h1 className="font-display text-3xl font-semibold">{d.settings}</h1>
      {sp.saved && <div className="rounded-xl bg-mint-100 p-3 text-sm text-mint">✓ {d.saved}</div>}
      {sp.error && <div className="rounded-xl bg-rose-100 p-3 text-sm text-rose">{d.err_unknown}</div>}
      {sp.welcome && <div className="rounded-xl bg-copper-100 p-4 text-sm text-copper-600">1 · {d.scannerPin} → 2 · {d.cards} → 3 · {d.team}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <form action={saveLoyalty} className="card space-y-4 p-6">
          <h2 className="font-semibold">{d.loyaltyRules}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{d.stampsRequired}</label><input name="stamps_required" type="number" min={1} max={50} defaultValue={lp?.stamps_required} className="field" /></div>
            <div><label className="label">{d.referralBonus}</label><input name="referral_bonus_stamps" type="number" min={0} max={10} defaultValue={lp?.referral_bonus_stamps} className="field" /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{d.rewardName} (EN)</label><input name="reward_name" defaultValue={reward?.name} className="field" /></div>
            <div><label className="label">{d.rewardName} (ع)</label><input name="reward_name_ar" defaultValue={reward?.name_ar ?? ''} className="field" dir="rtl" /></div>
          </div>
          <div><label className="label">{d.duplicateWindow}</label><input name="duplicate_window_seconds" type="number" min={0} max={86400} defaultValue={lp?.duplicate_window_seconds} className="field" /></div>
          <button className="btn-primary">{d.save}</button>
        </form>

        <div className="space-y-6">
          <form action={savePin} className="card space-y-4 p-6">
            <h2 className="font-semibold">{d.scannerPin}</h2>
            <input name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} required className="field w-40 text-center text-2xl tracking-[.6em]" dir="ltr" placeholder="••••" />
            <button className="btn-primary">{d.save}</button>
          </form>
          <div className="card space-y-2 p-6">
            <h2 className="font-semibold">{d.subscription}</h2>
            {sub ? (
              <>
                <div className="flex justify-between text-sm"><span className="text-ink-500">{d.plan}</span><span>{locale === 'ar' ? plan?.name_ar : plan?.name} · <span className="chip bg-bone-200">{sub.status}</span></span></div>
                <div className="flex justify-between text-sm"><span className="text-ink-500">EGP</span><span>{fmtEGP(locale, Number(sub.amount_egp))} / {locale === 'ar' ? 'شهر' : 'mo'}</span></div>
                <div className="flex justify-between text-sm"><span className="text-ink-500">{d.renews}</span><span>{fmtDate(locale, sub.current_period_end)}</span></div>
                <p className="pt-2 text-xs text-ink-500">InstaPay → BarberLoop. {locale === 'ar' ? 'يتم تأكيد الدفع من إدارة المنصة.' : 'Payments are confirmed by the platform admin.'}</p>
              </>
            ) : <p className="text-sm text-ink-500">—</p>}
          </div>
        </div>

        {isOwner && (
          <form action={saveShop} className="card space-y-4 p-6">
            <h2 className="font-semibold">{d.shopProfile}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">{d.shopName}</label><input name="name" defaultValue={shop?.name} className="field" required /></div>
              <div><label className="label">{d.shopNameAr}</label><input name="name_ar" defaultValue={shop?.name_ar ?? ''} className="field" dir="rtl" /></div>
            </div>
            <div><label className="label">{d.logoUrl}</label><input name="logo_url" defaultValue={shop?.logo_url ?? ''} className="field" dir="ltr" placeholder="https://…" /></div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">{d.city}</label><input name="city" defaultValue={shop?.city ?? ''} className="field" /></div>
              <div><label className="label">{d.phone}</label><input name="phone" defaultValue={shop?.phone ?? ''} className="field" dir="ltr" /></div>
              <div><label className="label">{d.brandColor}</label><input name="brand_color" type="color" defaultValue={st?.brand_color} className="field p-1" /></div>
            </div>
            <button className="btn-primary">{d.save}</button>
          </form>
        )}

        <form action={saveNotifications} className="card space-y-4 p-6">
          <h2 className="font-semibold">{d.whatsappSettings}</h2>
          <label className="flex items-center gap-3"><input type="checkbox" name="telegram_enabled" defaultChecked={st?.telegram_enabled} className="h-5 w-5 accent-copper" />{d.enableWhatsapp}</label>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{d.reminderDays}</label><input name="reminder_after_days" type="number" min={7} max={180} defaultValue={st?.reminder_after_days} className="field" /></div>
            <div><label className="label">Lang</label><select name="default_locale" defaultValue={st?.default_locale} className="field"><option value="ar">العربية</option><option value="en">English</option></select></div>
          </div>
          {!telegramConfigured() && <p className="rounded-xl bg-copper-100 p-3 text-xs text-copper-600">{d.mockNotice}</p>}
          <button className="btn-primary">{d.save}</button>
          <div>
            <h3 className="mb-2 mt-2 text-sm font-medium text-ink-500">{d.whatsappLog}</h3>
            <ul className="divide-y divide-ink/5 text-sm">
              {(wa ?? []).length === 0 && <li className="py-2 text-ink-500">{d.noData}</li>}
              {(wa ?? []).map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2">
                  <span>{m.trigger} <span className="text-ink-500" dir="ltr">#{String(m.chat_id).slice(-4)}</span></span>
                  <span className={`chip ${m.status === 'mocked' ? 'bg-bone-200 text-ink-500' : m.status === 'failed' ? 'bg-rose-100 text-rose' : 'bg-mint-100 text-mint'}`} title={m.error ?? ''}>{m.status}</span>
                </li>
              ))}
            </ul>
          </div>
        </form>
      </div>
    </div>
  );
}
