# BarberLoop

QR loyalty cards + free Telegram automation for barbershops and salons in Egypt.
Customers carry a printed QR card (no app). The barber scans it from an iPhone browser, taps **+1**, and the loyalty progress updates instantly. After the cycle (default **5 haircuts = 1 free haircut**) the customer redeems a free service and the cycle resets.

| App | Route | Who |
|---|---|---|
| Barber mobile scanner (PWA) | `/scanner` | barbers, managers, owners — Telegram login (verified phone) + 4-digit shop PIN |
| Owner dashboard | `/dashboard` (+ `/customers`, `/cards`, `/team`, `/settings`) | owners, managers |
| Super admin | `/admin` | platform staff (`users.platform_role = 'super_admin'`) |
| Customer loyalty page | `/c/<card-token>` | anyone holding the card — no login; optional “Get my stamps on Telegram” |
| Setup checklist | `/setup` | you, while connecting the free services |
| Interactive demo | `/demo` | prospects — works with no backend |

**Stack (all free tiers):** Next.js 15 on Vercel (App Router, TypeScript, Tailwind, Vercel Cron) · Supabase (Postgres 17, Auth, RLS) · Telegram Bot API (staff login + customer notifications) · jsQR (camera scanning that works in iPhone Safari) · `qrcode` (vector QR for print).

## What's in the box

```
supabase/
  migrations/            4 SQL migrations: schema, business-logic RPCs, RLS, EGP plans
  config.toml, seed.sql  local dev
public/barberloop-setup.sql   all migrations in one file to paste into the Supabase SQL Editor
public/demo/                  the no-backend interactive demo (served at /demo)
src/
  app/scanner            camera scanner, PIN pad, manual search, registration
  app/dashboard          owner dashboard, customers, QR cards + print sheet, team, settings
  app/admin              platform stats, shop suspend/activate, plans & pricing, mark InstaPay payments
  app/c/[token]          public customer card page
  app/api/scanner/*      pin, lookup, stamp, redeem, register, search  (see docs/API.md)
  app/api/telegram/*     bot webhook + one-tap webhook setup
  app/api/auth/telegram  free Telegram phone login
  app/api/cron/reminders daily 30-day reminders (vercel.json cron)
  app/setup              phone-friendly setup checklist
  lib/                   loyalty helpers, i18n (AR/EN), PIN session, rate limit, Supabase clients
tests/
  db/                    runs the REAL migrations on Postgres (PGlite) — loyalty, RLS isolation, security
  unit/                  loyalty helpers, phone normalisation, PIN cookie, validation, i18n parity
docs/                    ARCHITECTURE, API, DEPLOYMENT, TELEGRAM, TESTING report
```

## Key guarantees

- **Shop isolation:** every tenant table carries `shop_id`; RLS lets users see only shops they're employed at. Tested with two shops.
- **Transaction-safe stamps:** `add_stamp()` locks the customer row (`FOR UPDATE`), is **idempotent** (client sends an idempotency key; retries never double-stamp) and enforces a configurable **duplicate-scan window** (default 5 min).
- **No double redemptions:** `unique(customer_id, cycle_number)` + row lock + idempotency.
- **No direct writes:** clients cannot insert visits/redemptions or edit `current_stamps`; only audited `SECURITY DEFINER` functions can.
- **Honest notifications:** Telegram messages are queued in an outbox inside the stamp transaction; a message is marked `sent` only when Telegram returns a message id. Without a bot token they are marked `mocked`.
- **Service-role key** is used only in server-only code (`import 'server-only'` breaks the build if it leaks into the client).

## Deploy (free, from a phone)
See **docs/DEPLOYMENT.md**, or open `/setup` on the deployed site. In short: claim the Vercel deployment → create a Supabase project and run `barberloop-setup.sql` → create a bot with @BotFather → add 4 env vars in Vercel → Redeploy → tap **Connect Telegram bot**.

## Local development
```bash
npm install
cp .env.example .env.local
npm run dev        # http://localhost:3000 (shows /setup until keys are added)
npm test           # 68 tests: 30 database + 38 unit
```
