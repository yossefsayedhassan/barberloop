'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireShop } from '@/lib/context';
import { normalizePhone } from '@/lib/loyalty';

const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const back = (path: string, q: string) => redirect(`${path}?${q}`);

export async function generateCards(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/cards', ['owner', 'manager']);
  const count = z.coerce.number().int().min(1).max(500).catch(0).parse(f.get('count'));
  if (!count) return back('/dashboard/cards', 'error=invalid_count');
  const batch = str(f, 'batch').slice(0, 40) || null;
  const { error } = await sb.rpc('generate_cards', { p_shop: shopId, p_count: count, p_batch: batch });
  if (error) return back('/dashboard/cards', 'error=unknown');
  redirect(`/dashboard/cards/print?batch=${encodeURIComponent(batch ?? '')}&latest=${count}`);
}

export async function deactivateCard(f: FormData) {
  const { sb } = await requireShop('/dashboard/cards', ['owner', 'manager']);
  await sb.rpc('deactivate_card', { p_card_id: str(f, 'id') });
  revalidatePath('/dashboard/cards');
}

export async function addEmployee(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/team', ['owner', 'manager']);
  const phone = normalizePhone(str(f, 'phone'));
  const role = z.enum(['manager', 'barber']).catch('barber').parse(f.get('role'));
  const name = str(f, 'name').slice(0, 80);
  if (!phone || !name) return back('/dashboard/team', 'error=invalid_phone');
  const { error } = await sb.from('employees').insert({ shop_id: shopId, phone, display_name: name, role });
  if (error) return back('/dashboard/team', `error=${error.code === '23505' ? 'customer_exists' : 'forbidden'}`);
  // Link immediately if this phone already has an account (otherwise linked on first login by DB trigger).
  revalidatePath('/dashboard/team');
}

export async function toggleEmployee(f: FormData) {
  const { sb } = await requireShop('/dashboard/team', ['owner', 'manager']);
  await sb.from('employees').update({ is_active: str(f, 'active') !== 'true' }).eq('id', str(f, 'id'));
  revalidatePath('/dashboard/team');
}

export async function saveLoyalty(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/settings', ['owner', 'manager']);
  const parsed = z.object({
    stamps_required: z.coerce.number().int().min(1).max(50),
    referral_bonus_stamps: z.coerce.number().int().min(0).max(10),
    duplicate_window_seconds: z.coerce.number().int().min(0).max(86400),
  }).safeParse(Object.fromEntries(f));
  if (!parsed.success) return back('/dashboard/settings', 'error=invalid');
  const { data: lp } = await sb.from('loyalty_programs').select('id, reward_id').eq('shop_id', shopId).eq('is_active', true).single();
  await sb.from('loyalty_programs').update(parsed.data).eq('id', lp!.id);
  if (lp?.reward_id) {
    await sb.from('rewards').update({ name: str(f, 'reward_name').slice(0, 80) || 'Free haircut', name_ar: str(f, 'reward_name_ar').slice(0, 80) || null })
      .eq('id', lp.reward_id);
  }
  back('/dashboard/settings', 'saved=1');
}

export async function saveShop(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/settings', ['owner']);
  const logo = str(f, 'logo_url');
  if (logo && !/^https:\/\//.test(logo)) return back('/dashboard/settings', 'error=invalid');
  const phone = str(f, 'phone') ? normalizePhone(str(f, 'phone')) : null;
  await sb.from('shops').update({
    name: str(f, 'name').slice(0, 120), name_ar: str(f, 'name_ar').slice(0, 120) || null,
    logo_url: logo || null, city: str(f, 'city').slice(0, 80) || null, phone,
  }).eq('id', shopId);
  const color = str(f, 'brand_color');
  if (/^#[0-9A-Fa-f]{6}$/.test(color)) await sb.from('shop_settings').update({ brand_color: color }).eq('shop_id', shopId);
  back('/dashboard/settings', 'saved=1');
}

export async function savePin(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/settings', ['owner', 'manager']);
  const { error } = await sb.rpc('set_scanner_pin', { p_shop: shopId, p_pin: str(f, 'pin') });
  back('/dashboard/settings', error ? 'error=invalid_pin' : 'saved=1');
}

export async function saveNotifications(f: FormData) {
  const { sb, shopId } = await requireShop('/dashboard/settings', ['owner', 'manager']);
  const days = z.coerce.number().int().min(7).max(180).catch(30).parse(f.get('reminder_after_days'));
  await sb.from('shop_settings').update({
    telegram_enabled: f.get('telegram_enabled') === 'on', reminder_after_days: days,
    default_locale: f.get('default_locale') === 'en' ? 'en' : 'ar',
  }).eq('shop_id', shopId);
  back('/dashboard/settings', 'saved=1');
}
