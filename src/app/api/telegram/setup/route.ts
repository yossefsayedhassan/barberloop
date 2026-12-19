import { NextResponse } from 'next/server';
import { botInfo, telegramConfigured, tg, webhookSecret } from '@/lib/telegram';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

/**
 * Points the bot's webhook at THIS deployment. Idempotent and harmless (it can only point the bot
 * at its own URL), so it is safe to expose as the "Connect Telegram" button on /setup.
 */
export async function POST() {
  if (!telegramConfigured()) return NextResponse.json({ ok: false, error: 'TELEGRAM_BOT_TOKEN not set' }, { status: 400 });
  const url = `${env.appUrl.replace(/\/$/, '')}/api/telegram/webhook`;
  if (!url.startsWith('https://')) return NextResponse.json({ ok: false, error: 'App URL must be https' }, { status: 400 });
  const r = await tg('setWebhook', { url, secret_token: webhookSecret(), allowed_updates: ['message'], drop_pending_updates: true });
  await tg('setMyCommands', { commands: [{ command: 'start', description: 'BarberLoop' }, { command: 'stop', description: 'إيقاف الرسائل / Stop messages' }] });
  const b = await botInfo();
  return NextResponse.json({ ok: r.ok, bot: b?.username ?? null, webhook: url, error: r.ok ? undefined : r.description });
}
