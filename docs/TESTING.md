# Testing report — BarberLoop v0.2.0 (Telegram edition, 2026-12-20)

## Summary
| Check | Result |
|---|---|
| Database integration tests (real migrations on Postgres 17 via PGlite, run as `anon` / `authenticated` roles) | **30 / 30 passed** |
| Unit tests (loyalty, phones, QR parsing, PIN cookie, rate limit, validation, i18n parity, Telegram deep links & messages) | **38 / 38 passed** |
| TypeScript strict typecheck | passed |
| `next build` (compile + ESLint + types, 27 routes + middleware), with and without credentials | passed |
| Production server smoke test | with keys: `/scanner` → 307 login, unauthenticated stamp → 401. Without keys: every page renders the setup notice, `/setup` 200, `/demo` 200, `/onboarding` → `/setup`, webhook → 503, cron without auth → 401 |
| Interactive demo (headless Chrome, iPhone viewport) | PIN unlock, scan → stamp, duplicate-scan block, **real QR photo decode** of a generated card → registration flow, AR/EN switch; 0 JS errors |

## Bugs found and fixed during testing
1. Referrer lookup crashed when the referrer field held a non-phone string that looked numeric → wrapped normalisation in a safe sub-block.
2. `generate_cards` had ambiguous column/variable names in PL/pgSQL → `#variable_conflict use_column`.
3. `FORCE ROW LEVEL SECURITY` would have applied RLS to the function owner and broken `SECURITY DEFINER` RPCs on Supabase → removed (RLS still enabled on every table).
4. Build failed with TypeScript 7 (Next 15 can't load it) → pinned TypeScript 5.
5. Without credentials, `/dashboard` and `/onboarding` crashed because the page rendered in parallel with the guarded layout → `requireUser` now redirects to `/setup` first.

## Not tested here (needs your free accounts)
- Real Telegram traffic (bot token): login via shared contact, customer linking, message delivery. The logic is unit-tested and the webhook rejects unsigned calls, but it has not talked to Telegram's servers yet.
- Supabase Auth admin calls used by Telegram login (create user / sign in) against a live project.
- Live iPhone camera scanning after deployment (the demo's photo-scan path was tested with a real generated QR).
- Real parallel connections (PGlite is single-connection); protected by `FOR UPDATE` locks, unique constraints and idempotency keys.

## Test list
```
 ✓ tests/db/loyalty.db.test.ts > migrations & auth sync > creates profiles with E.164 phones from auth.users
 ✓ tests/db/loyalty.db.test.ts > migrations & auth sync > seeds plans in EGP
 ✓ tests/db/loyalty.db.test.ts > onboarding > owner creates a shop with defaults (5 stamps = free haircut, trial)
 ✓ tests/db/loyalty.db.test.ts > onboarding > owner invites a barber by phone; invite links when barber already signed up
 ✓ tests/db/loyalty.db.test.ts > onboarding > a barber cannot promote himself to owner
 ✓ tests/db/loyalty.db.test.ts > scanner PIN > only owner/manager can set the PIN; hash is never readable
 ✓ tests/db/loyalty.db.test.ts > scanner PIN > verifies the PIN and locks after 5 failures
 ✓ tests/db/loyalty.db.test.ts > QR cards > generates unique, unguessable tokens with sequential serials
 ✓ tests/db/loyalty.db.test.ts > QR cards > unassigned card lookup tells the barber to register a customer
 ✓ tests/db/loyalty.db.test.ts > QR cards > anonymous visitors see an unassigned card without private data
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > registers a customer on an unassigned card (Egyptian phone normalised)
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > adds a stamp by scanning, and blocks an accidental double scan
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > replays an idempotent retry without adding a second stamp
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > owner changes rules; barber cannot edit stamps directly
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > reaches the reward after 5 stamps, redeems once, cycle resets
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > database refuses two redemptions for the same cycle even if called directly
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > customer links Telegram from the card (bot webhook, service role); anon/staff cannot
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > referral: friend’s first stamp gives the referrer a bonus stamp and queues Telegram
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > referrer can be given as the printed card serial
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > card replacement keeps the customer and history; old card stops working
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > public customer page shows progress with masked data
 ✓ tests/db/loyalty.db.test.ts > loyalty engine > owner dashboard stats
 ✓ tests/db/loyalty.db.test.ts > tenant isolation (RLS) > another shop owner sees none of shop A’s data
 ✓ tests/db/loyalty.db.test.ts > tenant isolation (RLS) > anonymous users cannot read tables at all
 ✓ tests/db/loyalty.db.test.ts > tenant isolation (RLS) > a barber cannot read audit logs or message logs; nobody but the server reads login requests
 ✓ tests/db/loyalty.db.test.ts > tenant isolation (RLS) > customers without Telegram get no queued messages
 ✓ tests/db/loyalty.db.test.ts > automations > queues exactly one 30-day return reminder per absence (service role)
 ✓ tests/db/loyalty.db.test.ts > super admin > sees platform stats; owners cannot
 ✓ tests/db/loyalty.db.test.ts > super admin > suspending a shop stops all stamping
 ✓ tests/db/loyalty.db.test.ts > super admin > every sensitive action is audit-logged
 ✓ tests/unit/security.test.ts > scanner PIN session cookie > verifies for the same shop+user before expiry
 ✓ tests/unit/security.test.ts > scanner PIN session cookie > rejects other shops, other users, expiry and tampering
 ✓ tests/unit/security.test.ts > rate limiter > allows N per window then blocks
 ✓ tests/unit/security.test.ts > input validation > stamp needs exactly one of token / customerId and a safe idempotency key
 ✓ tests/unit/security.test.ts > input validation > register strips HTML brackets from names
 ✓ tests/unit/security.test.ts > input validation > lookup rejects tiny tokens
 ✓ tests/unit/loyalty.test.ts > progress > default 5-stamp cycle
 ✓ tests/unit/loyalty.test.ts > progress > surplus beyond one cycle (e.g. referral bonus) is kept and shown
 ✓ tests/unit/loyalty.test.ts > progress > guards bad input
 ✓ tests/unit/loyalty.test.ts > progress > redemption resets the cycle but keeps surplus
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > 01001234567 → +201001234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > 0100 123 4567 → +201001234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > +20 100 123 4567 → +201001234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > 00201001234567 → +201001234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > 201551234567 → +201551234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > 1221234567 → +201221234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > ٠١٠٠١٢٣٤٥٦٧ → +201001234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > +971501234567 → +971501234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > rejects 12345
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > rejects 01301234567
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > rejects 
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > rejects abc
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > converts Arabic-Indic and Persian digits
 ✓ tests/unit/loyalty.test.ts > Egyptian phone normalisation (mirrors SQL normalize_phone) > masks phones
 ✓ tests/unit/loyalty.test.ts > QR token parsing > accepts raw tokens and card URLs
 ✓ tests/unit/loyalty.test.ts > QR token parsing > rejects foreign QR codes
 ✓ tests/unit/loyalty.test.ts > scan debouncer (camera reads the same QR ~8×/s) > accepts once per window per token
 ✓ tests/unit/loyalty.test.ts > misc > maps RPC exceptions to stable codes
 ✓ tests/unit/loyalty.test.ts > misc > slugifies shop names
 ✓ tests/unit/telegram.test.ts > Telegram deep links > parses card links and login links
 ✓ tests/unit/telegram.test.ts > Telegram deep links > ignores junk
 ✓ tests/unit/telegram.test.ts > Telegram deep links > payloads stay within Telegram’s 64-char deep-link limit
 ✓ tests/unit/telegram.test.ts > Telegram messages > stamp update in Arabic and English with progress bar
 ✓ tests/unit/telegram.test.ts > Telegram messages > referral, reminder and redemption texts
 ✓ tests/unit/telegram.test.ts > Telegram messages > escapes HTML in names (Telegram parse_mode=HTML)
 ✓ tests/unit/i18n.test.ts > i18n > Arabic and English have identical keys
 ✓ tests/unit/i18n.test.ts > i18n > every RPC error has a translated message in both languages
 ✓ tests/unit/i18n.test.ts > i18n > Arabic strings are actually Arabic
```
