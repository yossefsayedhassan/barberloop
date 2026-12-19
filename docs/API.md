# API

All scanner endpoints require: a Supabase session cookie (Telegram login), active employment in the selected shop (`bl_shop` cookie or first membership) and — except `/pin` — a valid scanner-PIN cookie. Responses are JSON with `ok: boolean`; errors carry a stable `error` code. `Cache-Control: no-store`.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/scanner/pin` | `{ pin: "1234" }` | sets `bl_pin` cookie | `pin_wrong` 401, `pin_locked`, `pin_not_set`, `rate_limited` 429 (10/min) |
| DELETE | `/api/scanner/pin` | – | clears cookie | – |
| POST | `/api/scanner/lookup` | `{ token }` raw token or `https://…/c/<token>` | `{ card:{id,serial,status,token}, customer\|null, stamps_required }` | `card_not_found` 404 (also for other shops' cards) |
| POST | `/api/scanner/stamp` | `{ token \| customerId, idempotencyKey }` | `{ visit_id, customer_id, full_name, current_stamps, stamps_required, reward_ready, referral_qualified, replayed }` | `duplicate_scan` 409 (`detail` = seconds left), `card_unassigned`, `card_inactive`, `shop_inactive`, `customer_not_found` |
| POST | `/api/scanner/redeem` | `{ customerId, idempotencyKey }` | `{ redemption_id, current_stamps, cycle_number, replayed }` | `not_enough_stamps` 409 (`detail` = missing) |
| POST | `/api/scanner/register` | `{ fullName, phone, cardToken?, referrer?, notifyOptIn }` | `{ customer:{id, full_name, member_code, card_serial, referred_by} }` | `invalid_phone`, `customer_exists`, `card_not_available`, `referrer_not_found` |
| GET | `/api/scanner/search?q=` | name / phone / member code / `BL-00012` | `{ results:[…], stamps_required }` | – |
| GET | `/api/health` | – | `{ ok, supabase }` | – |

`idempotencyKey`: `[A-Za-z0-9_-]{8,80}`. Generate one per intended action and reuse it when retrying after a network error — the server replays the first result instead of stamping twice.

## Database RPCs (Supabase `rpc()`)
`create_shop(p_name, p_slug, p_owner_name, p_name_ar?, p_phone?, p_city?)` · `set_scanner_pin(p_shop, p_pin)` · `verify_scanner_pin(p_shop, p_pin)` · `generate_cards(p_shop, p_count≤500, p_batch?)` · `lookup_card(p_token)` · `register_customer(p_shop, p_full_name, p_phone, p_card_token?, p_referrer?, p_notify_opt_in?)` · `add_stamp(p_card_token?, p_customer_id?, p_idempotency_key?, p_source)` · `redeem_reward(p_customer_id, p_idempotency_key?)` · `replace_card(p_old_card_id, p_new_token)` · `deactivate_card(p_card_id)` · `get_public_card(p_token)` (anon) · `shop_dashboard_stats(p_shop)` · `platform_stats()` · `admin_set_shop_status(p_shop, p_status)` · `enqueue_inactivity_reminders()` (service role).

## Telegram, auth and cron
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/telegram/start` | rate-limited (10 / 10 min / IP) | create login code, set nonce cookie, return `t.me` deep link |
| POST | `/api/auth/telegram/poll` | nonce cookie | `{status:'pending', opened}` → `{status:'signed_in'}` (sets Supabase session) |
| POST | `/api/telegram/webhook` | `X-Telegram-Bot-Api-Secret-Token` | `/start c_<token>` links a customer, `/start login_<code>` + shared contact approves a login, `/stop` opts out |
| POST | `/api/telegram/setup` | none (idempotent: points the bot at this deployment only) | `setWebhook` + bot commands |
| GET | `/api/cron/reminders` | `Bearer $CRON_SECRET` (or Vercel cron UA when unset) | queue 30-day reminders, send all queued messages |

Service-role-only RPCs: `link_telegram(p_card_token, p_chat_id)`, `unlink_telegram(p_chat_id)`, `enqueue_inactivity_reminders()`.
