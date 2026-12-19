-- ============================================================================
-- BarberLoop — 0001 core schema
-- Multi-tenant loyalty platform. Every tenant-owned row carries shop_id.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- enums ----------
create type public.platform_role   as enum ('super_admin', 'user');
create type public.employee_role   as enum ('owner', 'manager', 'barber');
create type public.shop_status     as enum ('active', 'inactive', 'suspended');
create type public.card_status     as enum ('unassigned', 'active', 'replaced', 'deactivated');
create type public.visit_source    as enum ('scan', 'manual', 'referral_bonus', 'adjustment');
create type public.referral_status as enum ('pending', 'qualified', 'rejected');
create type public.sub_status      as enum ('trialing', 'active', 'past_due', 'canceled');
create type public.msg_status      as enum ('queued', 'sending', 'sent', 'failed', 'mocked', 'skipped');
create type public.login_status    as enum ('pending', 'approved', 'consumed', 'expired');

-- ---------- helper: updated_at ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- plans (platform pricing) ----------
create table public.plans (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[a-z0-9_]{2,32}$'),
  name             text not null,
  name_ar          text not null,
  price_egp        numeric(10,2) not null check (price_egp >= 0),
  setup_fee_egp    numeric(10,2) not null default 0 check (setup_fee_egp >= 0),
  max_employees    int not null default 5 check (max_employees > 0),
  telegram_enabled boolean not null default true,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------- users (profile mirror of auth.users) ----------
create table public.users (
  id            uuid primary key references auth.users(id) on delete cascade,
  phone         text unique check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  full_name     text check (char_length(full_name) <= 120),
  platform_role public.platform_role not null default 'user',
  locale        text not null default 'ar' check (locale in ('ar','en')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ---------- shops ----------
create table public.shops (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 2 and 120),
  name_ar           text check (char_length(name_ar) <= 120),
  slug              text not null unique check (slug ~ '^[a-z0-9-]{3,48}$'),
  logo_url          text check (logo_url is null or logo_url ~ '^https://'),
  phone             text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  city              text,
  address           text,
  status            public.shop_status not null default 'active',
  scanner_pin_hash  text,                      -- bcrypt via pgcrypto; never returned to clients
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index shops_status_idx on public.shops(status);

-- ---------- shop_settings ----------
create table public.shop_settings (
  shop_id                  uuid primary key references public.shops(id) on delete cascade,
  default_locale           text not null default 'ar' check (default_locale in ('ar','en')),
  timezone                 text not null default 'Africa/Cairo',
  brand_color              text not null default '#C8743A' check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  telegram_enabled         boolean not null default true,   -- free Telegram Bot API notifications
  reminder_after_days      int not null default 30 check (reminder_after_days between 7 and 180),
  webhook_url              text check (webhook_url is null or webhook_url ~ '^https://'),  -- future POS sync
  webhook_secret           text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

-- ---------- employees (users ↔ shops, many-to-many with role) ----------
create table public.employees (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops(id) on delete cascade,
  user_id      uuid references public.users(id) on delete cascade,
  phone        text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),  -- invite key; linked to user on first login
  display_name text not null check (char_length(display_name) between 1 and 80),
  role         public.employee_role not null default 'barber',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (shop_id, phone)
);
create unique index employees_shop_user_uq on public.employees(shop_id, user_id) where user_id is not null;
create index employees_user_idx on public.employees(user_id) where is_active;

-- ---------- rewards ----------
create table public.rewards (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  name_ar     text check (char_length(name_ar) <= 80),
  value_egp   numeric(10,2) check (value_egp is null or value_egp >= 0),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index rewards_shop_idx on public.rewards(shop_id);

-- ---------- loyalty_programs (configurable per shop) ----------
create table public.loyalty_programs (
  id                        uuid primary key default gen_random_uuid(),
  shop_id                   uuid not null references public.shops(id) on delete cascade,
  stamps_required           int not null default 5 check (stamps_required between 1 and 50),
  reward_id                 uuid references public.rewards(id) on delete set null,
  referral_bonus_stamps     int not null default 1 check (referral_bonus_stamps between 0 and 10),
  duplicate_window_seconds  int not null default 300 check (duplicate_window_seconds between 0 and 86400),
  is_active                 boolean not null default true,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create unique index loyalty_one_active_per_shop on public.loyalty_programs(shop_id) where is_active;

-- ---------- customers ----------
create table public.customers (
  id                      uuid primary key default gen_random_uuid(),
  shop_id                 uuid not null references public.shops(id) on delete cascade,
  full_name               text not null check (char_length(full_name) between 1 and 120),
  phone                   text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  member_code             text not null check (member_code ~ '^[A-Z0-9]{4,12}$'),
  notify_opt_in           boolean not null default true,
  telegram_chat_id        bigint,                          -- set when the customer taps "Get updates on Telegram"
  telegram_linked_at      timestamptz,
  referred_by_customer_id uuid references public.customers(id) on delete set null,
  current_stamps          int not null default 0 check (current_stamps >= 0),
  total_visits            int not null default 0 check (total_visits >= 0),
  total_redemptions       int not null default 0 check (total_redemptions >= 0),
  last_visit_at           timestamptz,
  last_reminder_at        timestamptz,
  notes                   text check (char_length(notes) <= 500),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (shop_id, phone),
  unique (shop_id, member_code),
  check (referred_by_customer_id is distinct from id)
);
create index customers_shop_name_idx  on public.customers(shop_id, full_name);
create index customers_shop_last_idx  on public.customers(shop_id, last_visit_at);

-- ---------- cards (physical QR cards) ----------
create table public.cards (
  id                  uuid primary key default gen_random_uuid(),
  shop_id             uuid not null references public.shops(id) on delete cascade,
  token               text not null unique check (token ~ '^[A-Za-z0-9_-]{20,64}$'),  -- unguessable, ≥120 bits
  serial              text not null check (serial ~ '^[A-Z0-9-]{4,24}$'),            -- human-readable, printed
  batch_label         text,
  status              public.card_status not null default 'unassigned',
  customer_id         uuid references public.customers(id) on delete set null,
  activated_at        timestamptz,
  deactivated_at      timestamptz,
  replaced_by_card_id uuid references public.cards(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (shop_id, serial),
  check (status <> 'unassigned' or customer_id is null),
  check (status <> 'active' or customer_id is not null)
);
create index cards_shop_status_idx on public.cards(shop_id, status);
create unique index cards_one_active_per_customer on public.cards(customer_id) where status = 'active';

-- ---------- visits (each stamp event) ----------
create table public.visits (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  customer_id      uuid not null references public.customers(id) on delete cascade,
  card_id          uuid references public.cards(id) on delete set null,
  employee_id      uuid references public.employees(id) on delete set null,
  stamps_added     int not null check (stamps_added between -50 and 50 and stamps_added <> 0),
  source           public.visit_source not null default 'scan',
  idempotency_key  text unique check (idempotency_key is null or char_length(idempotency_key) between 8 and 80),
  created_at       timestamptz not null default now()
);
create index visits_shop_created_idx     on public.visits(shop_id, created_at desc);
create index visits_customer_created_idx on public.visits(customer_id, created_at desc);

-- ---------- redemptions ----------
create table public.redemptions (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  customer_id      uuid not null references public.customers(id) on delete cascade,
  reward_id        uuid references public.rewards(id) on delete set null,
  employee_id      uuid references public.employees(id) on delete set null,
  stamps_spent     int not null check (stamps_spent > 0),
  cycle_number     int not null check (cycle_number > 0),
  idempotency_key  text unique,
  created_at       timestamptz not null default now(),
  unique (customer_id, cycle_number)          -- hard guarantee: one redemption per loyalty cycle
);
create index redemptions_shop_created_idx on public.redemptions(shop_id, created_at desc);

-- ---------- referrals ----------
create table public.referrals (
  id                    uuid primary key default gen_random_uuid(),
  shop_id               uuid not null references public.shops(id) on delete cascade,
  referrer_customer_id  uuid not null references public.customers(id) on delete cascade,
  referred_customer_id  uuid not null unique references public.customers(id) on delete cascade,  -- one referrer per customer
  status                public.referral_status not null default 'pending',
  bonus_stamps          int not null default 0 check (bonus_stamps >= 0),
  qualified_at          timestamptz,
  created_at            timestamptz not null default now(),
  check (referrer_customer_id <> referred_customer_id)
);
create index referrals_referrer_idx on public.referrals(referrer_customer_id);

-- ---------- subscriptions ----------
create table public.subscriptions (
  id                  uuid primary key default gen_random_uuid(),
  shop_id             uuid not null references public.shops(id) on delete cascade,
  plan_id             uuid not null references public.plans(id),
  status              public.sub_status not null default 'trialing',
  amount_egp          numeric(10,2) not null check (amount_egp >= 0),
  payment_method      text not null default 'instapay' check (payment_method in ('instapay','cash','bank_transfer','card','other')),
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz not null default now() + interval '14 days',
  last_payment_ref    text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index subscriptions_one_live_per_shop on public.subscriptions(shop_id) where status in ('trialing','active','past_due');

-- ---------- telegram_messages (outbox + delivery log; Telegram Bot API is free) ----------
create table public.telegram_messages (
  id                  uuid primary key default gen_random_uuid(),
  shop_id             uuid not null references public.shops(id) on delete cascade,
  customer_id         uuid references public.customers(id) on delete set null,
  trigger             text not null check (trigger in ('stamp','referral_bonus','return_reminder','reward_redeemed','manual')),
  language            text not null default 'ar' check (language in ('ar','en')),
  chat_id             bigint not null,
  variables           jsonb not null default '{}'::jsonb,
  status              public.msg_status not null default 'queued',
  provider_message_id text,
  error               text,
  attempts            int not null default 0,
  sent_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index tg_status_idx on public.telegram_messages(status, created_at) where status = 'queued';
create index tg_shop_idx   on public.telegram_messages(shop_id, created_at desc);

-- ---------- telegram_login_requests (free staff login: Telegram shares the verified phone) ----------
create table public.telegram_login_requests (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique check (code ~ '^[A-Za-z0-9]{16,40}$'),
  browser_hash      text not null,                  -- sha256 of an httpOnly cookie nonce: only the starting browser can finish
  status            public.login_status not null default 'pending',
  telegram_user_id  bigint,
  phone             text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  first_name        text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default now() + interval '10 minutes'
);
create index tg_login_user_idx on public.telegram_login_requests(telegram_user_id, created_at desc);

-- ---------- notifications (in-app, for owners/admins) ----------
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid references public.shops(id) on delete cascade,
  user_id     uuid references public.users(id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);
create index notifications_shop_idx on public.notifications(shop_id, created_at desc);

-- ---------- audit_logs (append-only) ----------
create table public.audit_logs (
  id             bigint generated always as identity primary key,
  shop_id        uuid references public.shops(id) on delete set null,
  actor_user_id  uuid,
  action         text not null,
  entity         text,
  entity_id      text,
  meta           jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);
create index audit_shop_created_idx on public.audit_logs(shop_id, created_at desc);
create index audit_action_idx       on public.audit_logs(action, created_at desc);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['plans','users','shops','shop_settings','employees','rewards','loyalty_programs',
                           'customers','cards','subscriptions','telegram_messages']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;
