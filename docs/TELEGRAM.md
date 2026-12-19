# Telegram (free) — staff login + customer notifications

BarberLoop uses one Telegram bot for two things. Both are free: Telegram charges nothing for bots or messages.

## 1. Staff login (replaces paid SMS codes)
1. `/login` → **Continue with Telegram** → the browser stores an httpOnly nonce cookie and opens `t.me/<bot>?start=login_<code>`.
2. The bot asks the user to tap **Share my number** (`request_contact`). Telegram only lets a user share *their own* verified number; the webhook also checks `contact.user_id === from.id`.
3. The browser polls `/api/auth/telegram/poll`. Only the browser holding the nonce can finish. The server finds or creates the Supabase user for that phone, rotates a random password and signs the browser in. Login requests expire after 10 minutes and are consumed once.
4. Pending employee invites with that phone are linked. Numbers in `SUPER_ADMIN_PHONE` become platform admins.

## 2. Customer notifications (replaces WhatsApp)
- Customers still need **no app install** for the card. The card page has a **Get my stamps on Telegram** button → `t.me/<bot>?start=c_<card token>` → the bot links that chat to the card (`link_telegram`, service role only).
- Triggers: stamp added (with ●●●○○ progress), referral bonus, reward redeemed, 30-day return reminder (daily Vercel Cron).
- `/stop` in the bot opts out. If a customer blocks the bot, Telegram returns 403 and BarberLoop turns off their notifications.
- Customers who never connect Telegram simply get no messages. Nothing is queued for them.

## Delivery guarantees
- Messages are queued in `telegram_messages` inside the same database transaction as the stamp, then sent right after the HTTP response (`after()`), with retries for 429/5xx via the daily cron.
- `status = 'sent'` only with a Telegram `message_id`. Without `TELEGRAM_BOT_TOKEN`: `mocked`, never `sent`.
- Webhook requests are verified with `X-Telegram-Bot-Api-Secret-Token` (derived from the bot token). `/setup` → **Connect Telegram bot** calls `setWebhook` for this deployment.

## Create the bot (1 minute, from your phone)
Telegram → **@BotFather** → `/newbot` → display name (e.g. *BarberLoop Cut Lab*) → username ending in `bot` → copy the token into Vercel as `TELEGRAM_BOT_TOKEN` → Redeploy → `/setup` → Connect.
Optional polish in BotFather: `/setuserpic` (your logo) and `/setdescription`.
