import 'server-only';
import { createHash } from 'node:crypto';
import { renderMessage, type Trigger, type Vars } from '@/lib/messages';
import { supabaseAdmin } from '@/lib/supabase/admin';

/**
 * Telegram Bot API (free). HARD RULE: a message is marked 'sent' only when Telegram returned a message_id.
 * Without TELEGRAM_BOT_TOKEN everything runs in mock mode and rows are marked 'mocked' — never 'sent'.
 */
export const botToken = () => process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
export const telegramConfigured = () => /^\d+:[A-Za-z0-9_-]{30,}$/.test(botToken());

/** Secret Telegram echoes in X-Telegram-Bot-Api-Secret-Token; derived so no extra env var is needed. */
export const webhookSecret = () => createHash('sha256').update('barberloop-webhook:' + botToken()).digest('hex').slice(0, 48);

export async function tg<T = any>(method: string, body: Record<string, unknown> = {}): Promise<{ ok: boolean; result?: T; description?: string; error_code?: number }> {
  if (!telegramConfigured()) return { ok: false, description: 'TELEGRAM_BOT_TOKEN not set' };
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken()}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
    });
    return await res.json();
  } catch (e) {
    return { ok: false, description: String(e) };
  }
}

let me: { username: string; first_name: string } | null = null;
export async function botInfo() {
  if (me) return me;
  const r = await tg<{ username: string; first_name: string }>('getMe');
  if (r.ok && r.result) me = r.result;
  return me;
}
export async function botLink(payload: string) {
  const b = await botInfo();
  return b ? `https://t.me/${b.username}?start=${payload}` : null;
}

export async function sendText(chatId: number | string, html: string, extra: Record<string, unknown> = {}) {
  return tg<{ message_id: number }>('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
}

/**
 * Drains queued rows of telegram_messages (optionally for one shop). Safe to call concurrently:
 * each row is claimed with a conditional update before sending.
 */
export async function dispatchQueued(opts: { shopId?: string; limit?: number } = {}) {
  const db = supabaseAdmin();
  let q = db.from('telegram_messages')
    .select('id, shop_id, chat_id, trigger, language, variables, attempts, shops(name, name_ar)')
    .eq('status', 'queued').lt('attempts', 5).order('created_at').limit(opts.limit ?? 50);
  if (opts.shopId) q = q.eq('shop_id', opts.shopId);
  const { data: rows } = await q;
  const out = { sent: 0, mocked: 0, failed: 0 };
  for (const m of rows ?? []) {
    const { data: claimed } = await db.from('telegram_messages').update({ status: 'sending', attempts: m.attempts + 1 })
      .eq('id', m.id).eq('status', 'queued').select('id');
    if (!claimed?.length) continue;
    const shop = m.shops as unknown as { name: string; name_ar: string | null } | null;
    const lang = m.language === 'en' ? 'en' : 'ar';
    const text = renderMessage(m.trigger as Trigger, lang, m.variables as Vars, (lang === 'ar' && shop?.name_ar) || shop?.name || 'BarberLoop');
    if (!telegramConfigured()) {
      await db.from('telegram_messages').update({ status: 'mocked', error: 'mock mode: TELEGRAM_BOT_TOKEN not set, not sent' }).eq('id', m.id);
      out.mocked++;
      continue;
    }
    const r = await sendText(m.chat_id, text);
    if (r.ok && r.result?.message_id) {
      await db.from('telegram_messages').update({ status: 'sent', provider_message_id: String(r.result.message_id), sent_at: new Date().toISOString(), error: null }).eq('id', m.id);
      out.sent++;
    } else {
      const retry = (r.error_code === 429 || (r.error_code ?? 500) >= 500) && m.attempts + 1 < 5;
      await db.from('telegram_messages').update({ status: retry ? 'queued' : 'failed', error: (r.description ?? 'unknown').slice(0, 500) }).eq('id', m.id);
      if (r.error_code === 403) await db.from('customers').update({ notify_opt_in: false }).eq('telegram_chat_id', m.chat_id); // user blocked the bot
      out.failed++;
    }
  }
  return out;
}
