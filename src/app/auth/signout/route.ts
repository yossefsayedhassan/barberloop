import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { PIN_COOKIE } from '@/lib/pin-session';

export async function POST(req: Request) {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  const res = NextResponse.redirect(new URL('/login', req.url), { status: 303 });
  res.cookies.delete(PIN_COOKIE);
  return res;
}
