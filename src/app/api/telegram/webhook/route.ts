import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sendText, telegramConfigured, webhookSecret } from '@/lib/telegram';
import { parseStart, stampBar } from '@/lib/messages';
import { normalizePhone } from '@/lib/loyalty';

export const dynamic = 'force-dynamic';

const HELP = 'BarberLoop 💈\n\nاضغط زر «تابع على تيليجرام» في صفحة كارتك لتصلك أختامك هنا.\nTap “Get updates on Telegram” on your card page to receive your stamps here.\n\n/stop — إيقاف الرسائل / stop messages';

/** Telegram → BarberLoop. Verified with the secret token Telegram echoes back (set by /api/telegram/setup). */
export async function POST(req: Request) {
  if (!telegramConfigured()) return NextResponse.json({ ok: false }, { status: 503 });
  const given = Buffer.from(req.headers.get('x-telegram-bot-api-secret-token') ?? '');
  const want = Buffer.from(webhookSecret());
  if (given.length !== want.length || !timingSafeEqual(given, want)) return NextResponse.json({ ok: false }, { status: 401 });

  const update = await req.json().catch(() => null);
  const msg = update?.message;
  if (!msg?.chat?.id || msg.chat.type !== 'private') return NextResponse.json({ ok: true });
  const chatId: number = msg.chat.id;
  const db = supabaseAdmin();

  try {
    // 1) staff login: the user shared their own contact via the request_contact button
    if (msg.contact) {
      if (msg.contact.user_id !== msg.from?.id) {
        await sendText(chatId, '⚠️ شارك رقمك أنت فقط / Please share your own number.');
        return NextResponse.json({ ok: true });
      }
      const phone = normalizePhone(String(msg.contact.phone_number));
      const { data: pending } = await db.from('telegram_login_requests').select('id')
        .eq('telegram_user_id', msg.from.id).eq('status', 'pending').gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }).limit(1);
      if (!phone || !pending?.length) {
        await sendText(chatId, 'انتهت صلاحية طلب الدخول — ارجع للمتصفح وابدأ من جديد.\nLogin request expired — start again in the browser.', { reply_markup: { remove_keyboard: true } });
        return NextResponse.json({ ok: true });
      }
      await db.from('telegram_login_requests').update({ status: 'approved', phone, first_name: msg.from.first_name ?? null }).eq('id', pending[0].id);
      await sendText(chatId, '✅ تم التحقق. ارجع للمتصفح — هيدخلك تلقائيًا.\n✅ Verified. Go back to your browser — you will be signed in automatically.', { reply_markup: { remove_keyboard: true } });
      return NextResponse.json({ ok: true });
    }

    const text: string = msg.text ?? '';
    if (/^\/stop/.test(text)) {
      await db.rpc('unlink_telegram', { p_chat_id: chatId });
      await sendText(chatId, '🔕 تم إيقاف الرسائل. / Messages stopped.');
      return NextResponse.json({ ok: true });
    }

    const start = parseStart(text);
    if (start.kind === 'card') {
      const { data } = await db.rpc('link_telegram', { p_card_token: start.token, p_chat_id: chatId });
      if (!data?.ok) await sendText(chatId, '❌ الكارت غير مفعّل. / This card is not active.');
      else await sendText(chatId,
        `✅ <b>${data.shop_ar ?? data.shop}</b>\nأهلاً ${data.first_name}! هتوصلك أختامك هنا.\n${stampBar(data.stamps, data.required)}  ${data.stamps}/${data.required}\n\nHi ${data.first_name}! Your stamps will arrive here.`);
      return NextResponse.json({ ok: true });
    }
    if (start.kind === 'login') {
      const { data: rows } = await db.from('telegram_login_requests').update({ telegram_user_id: msg.from.id })
        .eq('code', start.code).eq('status', 'pending').gt('expires_at', new Date().toISOString()).select('id');
      if (!rows?.length) {
        await sendText(chatId, 'انتهت صلاحية الرابط. / This login link expired.');
        return NextResponse.json({ ok: true });
      }
      await sendText(chatId, '🔐 تسجيل دخول BarberLoop\nاضغط الزر بالأسفل لمشاركة رقمك (تيليجرام يتحقق منه).\n\nTap the button below to share your phone number (verified by Telegram).', {
        reply_markup: { keyboard: [[{ text: '📱 مشاركة رقمي / Share my number', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
      });
      return NextResponse.json({ ok: true });
    }
    await sendText(chatId, HELP);
  } catch (e) {
    console.error('[telegram webhook]', e);
  }
  return NextResponse.json({ ok: true });   // always 200 so Telegram doesn't retry-storm
}
