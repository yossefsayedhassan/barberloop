import { cookies } from 'next/headers';
import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { isSupabaseConfigured } from '@/lib/env';
import { PIN_COOKIE, verifyPinSession } from '@/lib/pin-session';
import { SetupNotice } from '@/components/ui';
import { ScannerApp } from './ScannerApp';

export const metadata = { title: 'Scanner' };
export const dynamic = 'force-dynamic';

export default async function ScannerPage() {
  if (!isSupabaseConfigured()) return <SetupNotice />;
  const { user, membership, shopId, sb } = await requireShop('/scanner');
  const { locale, d } = await getI18n();
  const unlocked = await verifyPinSession((await cookies()).get(PIN_COOKIE)?.value, shopId, user.id);
  const { data: lp } = await sb.from('loyalty_programs').select('stamps_required').eq('shop_id', shopId).eq('is_active', true).maybeSingle();
  const shopName = locale === 'ar' && membership.shops.name_ar ? membership.shops.name_ar : membership.shops.name;
  return (
    <ScannerApp
      locale={locale}
      initialUnlocked={unlocked}
      shopName={shopName}
      staffName={membership.display_name}
      canManage={membership.role !== 'barber'}
      stampsRequired={lp?.stamps_required ?? 5}
      d={JSON.parse(JSON.stringify(d, (_k, v) => (typeof v === 'function' ? undefined : v)))}
    />
  );
}
