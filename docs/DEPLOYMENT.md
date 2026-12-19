# Deployment — 100% free, doable from an iPhone

You need three free accounts: **Vercel** (hosting), **Supabase** (database + auth), **Telegram** (bot). No SMS or WhatsApp costs.
The deployed site has a built-in checklist at **`/setup`** that shows what's still missing, so you can follow along there.

## 1. Claim the Vercel deployment
Open the claim link you received → sign in to Vercel (free Hobby plan) → the project moves into your account and keeps its URL.
*(Deploying yourself instead: push this folder to GitHub → vercel.com → Add New → Project → Import → Deploy.)*

## 2. Supabase database
1. supabase.com → New project → Region **Frankfurt (eu-central-1)** → set a DB password.
2. **SQL Editor** → New query → paste the contents of `/barberloop-setup.sql` (`/setup` has a **Copy SQL** button) → **Run**. It creates all tables, functions, security policies and the default EGP plans.
3. **Project Settings → API**: copy *Project URL*, *anon public* key, *service_role* key.
4. Authentication → Providers → **Email** must stay enabled (it is by default). Staff log in through Telegram, and BarberLoop uses an internal email identity behind the scenes.

## 3. Telegram bot
@BotFather → `/newbot` → copy the token. (Details: docs/TELEGRAM.md)

## 4. Environment variables (Vercel → Project → Settings → Environment Variables)
| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key (**server only**, never in a `NEXT_PUBLIC_` var) |
| `TELEGRAM_BOT_TOKEN` | from BotFather |
| `SUPER_ADMIN_PHONE` | your mobile, e.g. `01001234567` |
| `CRON_SECRET` *(optional)* | any random string; Vercel sends it to the daily cron |
| `NEXT_PUBLIC_APP_URL` *(optional)* | only if you add a custom domain. **Set it before printing cards.** |

Then **Deployments → ⋯ → Redeploy**.

## 5. Finish
`/setup` → **Connect Telegram bot** → all checks green → `/login` → Continue with Telegram → create your shop → Settings: scanner PIN → QR cards: generate & print → Team: add barbers by phone. Barbers open `/scanner` in Safari → Share → **Add to Home Screen**.

## Free-tier limits to know
- Supabase free projects pause after 7 days without traffic. A shop that scans daily never hits that. Data is kept, and you can resume from the dashboard.
- Vercel Hobby: cron runs once a day (enough for the 30-day reminders), non-commercial use per Vercel's terms. Upgrade to Pro ($20/mo) once you charge shops.
- Telegram: free, ~30 messages/second per bot.
