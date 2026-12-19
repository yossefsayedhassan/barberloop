import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { botLink, telegramConfigured } from '@/lib/telegram';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
const LOGIN_COOKIE = 'bl_tglogin';

/** Step 1 of free staff login: create a one-time code and a deep link into the bot. */
export async function POST() {
  if (!telegramConfigured()) return NextResponse.json({ ok: false, error: 'telegram_not_configured' }, { status: 503 });
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (!rateLimit(`tglogin:${ip}`, 10, 10 * 60_000)) return NextResponse.json({ ok: false, error: 'rate_limited' }, { status: 429 });

  const code = randomBytes(12).toString('hex');           // 24 chars
  const nonce = randomBytes(24).toString('base64url');
  const { error } = await supabaseAdmin().from('telegram_login_requests')
    .insert({ code, browser_hash: createHash('sha256').update(nonce).digest('hex') });
  if (error) return NextResponse.json({ ok: false, error: 'unknown' }, { status: 500 });
  const url = await botLink(`login_${code}`);
  (await cookies()).set(LOGIN_COOKIE, `${code}.${nonce}`, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600,
  });
  return NextResponse.json({ ok: true, url });
}
