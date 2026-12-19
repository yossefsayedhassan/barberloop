import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { dispatchQueued } from '@/lib/telegram';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Daily Vercel Cron (vercel.json): queue 30-day "time for your next cut" reminders, then send
 * everything still queued (also retries messages that hit Telegram rate limits).
 * Auth: Vercel sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.
 * Without CRON_SECRET it accepts Vercel's cron user-agent; the job is idempotent (one reminder per absence).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const ok = secret ? req.headers.get('authorization') === `Bearer ${secret}` : (req.headers.get('user-agent') ?? '').startsWith('vercel-cron');
  if (!ok) return NextResponse.json({ ok: false }, { status: 401 });
  const db = supabaseAdmin();
  const { data: queued, error } = await db.rpc('enqueue_inactivity_reminders');
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  await db.from('telegram_login_requests').update({ status: 'expired' }).eq('status', 'pending').lt('expires_at', new Date().toISOString());
  const sent = await dispatchQueued({ limit: 500 });
  return NextResponse.json({ ok: true, reminders_queued: queued, ...sent });
}
