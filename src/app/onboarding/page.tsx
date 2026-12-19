import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { slugify } from '@/lib/loyalty';
import { Logo } from '@/components/ui';

export const metadata = { title: 'Set up your shop' };

async function createShop(formData: FormData) {
  'use server';
  const { sb } = await requireUser('/onboarding');
  const name = String(formData.get('name') ?? '').trim();
  const nameAr = String(formData.get('name_ar') ?? '').trim();
  const owner = String(formData.get('owner') ?? '').trim();
  const city = String(formData.get('city') ?? '').trim();
  const base = slugify(String(formData.get('slug') || name));
  const slug = base.length >= 3 ? base : `${base}-shop`;
  const { error } = await sb.rpc('create_shop', { p_name: name, p_slug: slug, p_owner_name: owner, p_name_ar: nameAr || null, p_city: city || null });
  if (error) redirect(`/onboarding?error=${encodeURIComponent(error.message.includes('duplicate') ? 'slug_taken' : 'unknown')}`);
  redirect('/dashboard/settings?welcome=1');
}

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { memberships } = await requireUser('/onboarding');
  if (memberships.length) redirect('/dashboard');
  const { d, locale } = await getI18n();
  const { error } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <Logo />
      <h1 className="mt-8 font-display text-3xl font-semibold">{d.onboardingTitle}</h1>
      <form action={createShop} className="card mt-6 space-y-4 p-6">
        <div><label className="label">{d.shopName}</label><input name="name" className="field" required minLength={2} maxLength={120} /></div>
        <div><label className="label">{d.shopNameAr}</label><input name="name_ar" className="field" dir="rtl" maxLength={120} /></div>
        <div><label className="label">{d.ownerName}</label><input name="owner" className="field" required maxLength={80} /></div>
        <div><label className="label">{d.city}</label><input name="city" className="field" placeholder={locale === 'ar' ? 'القاهرة' : 'Cairo'} /></div>
        <div><label className="label">{d.slug}</label><input name="slug" className="field" dir="ltr" pattern="[a-z0-9-]{3,40}" placeholder="cut-lab-maadi" /></div>
        {error && <p className="text-sm text-rose">{error === 'slug_taken' ? 'This link name is taken / الاسم مستخدم' : d.err_unknown}</p>}
        <button className="btn-copper w-full">{d.createShop}</button>
      </form>
    </main>
  );
}
