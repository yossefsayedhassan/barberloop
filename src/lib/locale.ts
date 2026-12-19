import 'server-only';
import { cookies, headers } from 'next/headers';
import { DEFAULT_LOCALE, getDict, isLocale, type Locale } from '@/lib/i18n';

export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get('bl_locale')?.value;
  if (isLocale(c)) return c;
  const al = (await headers()).get('accept-language') ?? '';
  return al.toLowerCase().startsWith('en') ? 'en' : DEFAULT_LOCALE;
}

export async function getI18n() {
  const locale = await getLocale();
  return { locale, d: getDict(locale) };
}
