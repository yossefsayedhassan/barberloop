import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';

export type Membership = {
  id: string;
  shop_id: string;
  role: 'owner' | 'manager' | 'barber';
  display_name: string;
  shops: { id: string; name: string; name_ar: string | null; slug: string; status: string; logo_url: string | null };
};

/** Signed-in user + their shop memberships. Redirects to /login when signed out. */
export async function requireUser(next = '/dashboard') {
  if (!isSupabaseConfigured()) redirect('/setup');
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const { data: profile } = await sb.from('users').select('id, phone, full_name, platform_role, locale').eq('id', user.id).single();
  const { data: memberships } = await sb
    .from('employees')
    .select('id, shop_id, role, display_name, shops(id, name, name_ar, slug, status, logo_url)')
    .eq('user_id', user.id)
    .eq('is_active', true);
  return { sb, user, profile, memberships: (memberships ?? []) as unknown as Membership[] };
}

/** Active shop context (selected via bl_shop cookie, defaults to first membership). */
export async function requireShop(next = '/dashboard', roles?: Membership['role'][]) {
  const ctx = await requireUser(next);
  if (ctx.memberships.length === 0) redirect(ctx.profile?.platform_role === 'super_admin' ? '/admin' : '/onboarding');
  const selected = (await cookies()).get('bl_shop')?.value;
  const m = ctx.memberships.find((x) => x.shop_id === selected) ?? ctx.memberships[0];
  if (roles && !roles.includes(m.role)) redirect('/scanner');
  return { ...ctx, membership: m, shopId: m.shop_id };
}
