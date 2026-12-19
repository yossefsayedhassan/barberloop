import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';
import { normalizePhone } from '@/lib/loyalty';

export const dynamic = 'force-dynamic';
const LOGIN_COOKIE = 'bl_tglogin';

/**
 * Step 2: the browser polls. Once the bot received the user's own (Telegram-verified) phone number,
 * we find-or-create the Supabase user for that phone and sign this browser in.
 * Only the browser holding the httpOnly nonce cookie from step 1 can complete the login.
 */
export async function POST() {
  const jar = await cookies();
  const [code, nonce] = (jar.get(LOGIN_COOKIE)?.value ?? '').split('.');
  if (!code || !nonce) return NextResponse.json({ ok: false, error: 'expired' }, { status: 400 });
  const db = supabaseAdmin();
  const { data: reqRow } = await db.from('telegram_login_requests').select('*').eq('code', code).maybeSingle();
  if (!reqRow || reqRow.browser_hash !== createHash('sha256').update(nonce).digest('hex')) return NextResponse.json({ ok: false, error: 'expired' }, { status: 400 });
  if (new Date(reqRow.expires_at) < new Date() && reqRow.status === 'pending') return NextResponse.json({ ok: false, error: 'expired' }, { status: 400 });
  if (reqRow.status === 'pending') return NextResponse.json({ ok: true, status: 'pending', opened: !!reqRow.telegram_user_id });
  if (reqRow.status !== 'approved') return NextResponse.json({ ok: false, error: 'expired' }, { status: 400 });

  // consume exactly once
  const { data: consumed } = await db.from('telegram_login_requests').update({ status: 'consumed' }).eq('id', reqRow.id).eq('status', 'approved').select('id');
  if (!consumed?.length) return NextResponse.json({ ok: false, error: 'expired' }, { status: 400 });

  const phone: string = reqRow.phone;
  const password = randomBytes(32).toString('base64url');   // rotated every login; never shown or stored by us
  const { data: existing } = await db.from('users').select('id').eq('phone', phone).maybeSingle();
  let email: string;
  if (existing) {
    const { data: u } = await db.auth.admin.getUserById(existing.id);
    email = u.user?.email ?? `tg${reqRow.telegram_user_id}@users.barberloop.app`;
    await db.auth.admin.updateUserById(existing.id, { email, password, email_confirm: true });
  } else {
    email = `tg${reqRow.telegram_user_id}@users.barberloop.app`;
    const { error } = await db.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { phone, full_name: reqRow.first_name, telegram_user_id: reqRow.telegram_user_id },
    });
    if (error && !/already/i.test(error.message)) return NextResponse.json({ ok: false, error: 'unknown' }, { status: 500 });
    if (error) {
      const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
      const u = list.users.find((x) => x.email === email);
      if (!u) return NextResponse.json({ ok: false, error: 'unknown' }, { status: 500 });
      await db.auth.admin.updateUserById(u.id, { password });
      await db.from('users').update({ phone }).eq('id', u.id);
    }
  }

  const sb = await supabaseServer();
  const { data: session, error: signErr } = await sb.auth.signInWithPassword({ email, password });
  if (signErr || !session.user) return NextResponse.json({ ok: false, error: 'unknown' }, { status: 500 });

  // link pending employee invites for this phone; bootstrap the platform owner
  await db.from('employees').update({ user_id: session.user.id }).eq('phone', phone).is('user_id', null);
  const admin = (process.env.SUPER_ADMIN_PHONE ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  if (admin.map(normalizePhone).includes(phone)) await db.from('users').update({ platform_role: 'super_admin' }).eq('id', session.user.id);

  jar.delete(LOGIN_COOKIE);
  return NextResponse.json({ ok: true, status: 'signed_in' });
}
