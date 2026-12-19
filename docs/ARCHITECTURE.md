# Architecture

```
 iPhone Safari (barber)        Owner / Admin browser         Customer phone camera        Telegram app
   /scanner (PWA)                /dashboard  /admin            /c/<token>                   @YourBot
        │ fetch /api/scanner/*        │ server actions             │ "Get stamps on Telegram"    │
        ▼                             ▼                            ▼                             ▼
 ┌──────────────────────────── Next.js on Vercel (free Hobby) ──────────────────────────────────────┐
 │ middleware (session refresh, route gating) · scannerGuard (user → membership → PIN → rate limit)  │
 │ /api/auth/telegram (free phone login) · /api/telegram/webhook (secret-token verified)            │
 │ after(): send queued Telegram messages right after each stamp · Vercel Cron 09:00 UTC reminders   │
 └───────────────┬──────────────────────────────────────────────────────┬───────────────────────────┘
                 │ anon key + user JWT (RLS applies)                     │ service role (server only)
                 ▼                                                      ▼
 ┌──────────────────────────────────── Supabase Postgres (free) ────────────────────────────────────┐
 │ RLS on every table · SECURITY DEFINER RPCs: add_stamp, redeem_reward, register_customer, …       │
 │ telegram_messages = OUTBOX (queued → sending → sent | failed | mocked) · audit_logs append-only   │
 └──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## Data model (15 required tables + plans)
`shops`, `shop_settings`, `users` (mirror of auth.users), `employees` (user↔shop with role owner/manager/barber; invited by phone, linked on first login), `customers`, `cards` (token ≥ 144 bits, printable serial `BL-00001`, status unassigned/active/replaced/deactivated), `visits` (every stamp, incl. referral bonuses), `loyalty_programs` (stamps_required 1–50, referral bonus, duplicate window), `rewards`, `redemptions` (unique per cycle), `referrals` (one referrer per customer, qualifies on first stamp), `subscriptions` (EGP, InstaPay), `telegram_messages`, `telegram_login_requests`, `notifications`, `audit_logs`, `plans`.

## Loyalty rules
- `+1` per visit. Reward ready when `current_stamps ≥ stamps_required`.
- Redeem spends exactly one cycle and keeps any surplus (e.g. a referral bonus earned at 5/5) → cycle resets.
- Referral: new customer registered with referrer's phone / member code / card serial → on their **first** stamp the referrer gets `referral_bonus_stamps` + Telegram alert. Never paid twice.

## Scanner security layers
1. Supabase session obtained through Telegram (Telegram-verified phone of the employee).
2. Shop membership (RLS + `is_shop_member`).
3. 4-digit shop PIN (bcrypt in DB, lockout after 5 failures / 15 min) → HMAC-signed httpOnly cookie bound to shop+user, 12 h.
4. Per-user/IP rate limit on API routes; DB duplicate-scan window; idempotency keys; full audit log.

## Future POS integration
`shop_settings.webhook_url` + `webhook_secret` are reserved for pushing visit events to a cashier/POS system. Implementation path: an `after insert on visits` trigger that enqueues into an outbox table, drained by a server route that POSTs a signed JSON payload (same pattern as Telegram).
