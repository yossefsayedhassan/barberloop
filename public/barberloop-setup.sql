-- BarberLoop — complete database setup. Paste into Supabase → SQL Editor → Run (once).

-- ===== 20261219000001_schema.sql =====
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

-- ===== 20261219000002_functions.sql =====
-- ============================================================================
-- BarberLoop — 0002 business logic (transaction-safe RPCs)
-- All mutations of loyalty state go through these SECURITY DEFINER functions.
-- Clients have NO direct insert/update rights on visits, redemptions, cards.
-- ============================================================================

-- ---------- identity helpers ----------
create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and platform_role = 'super_admin');
$$;

create or replace function public.has_shop_role(p_shop uuid, p_roles public.employee_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.employees e
    where e.shop_id = p_shop and e.user_id = auth.uid() and e.is_active and e.role = any(p_roles)
  );
$$;

create or replace function public.is_shop_member(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_shop_role(p_shop, array['owner','manager','barber']::public.employee_role[]);
$$;

create or replace function public.current_employee_id(p_shop uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.employees where shop_id = p_shop and user_id = auth.uid() and is_active limit 1;
$$;

-- Egyptian-first phone normalisation → E.164
create or replace function public.normalize_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p,''), '[^0-9+]', '', 'g');
begin
  -- Arabic-Indic digits are converted client-side; here we only accept ASCII.
  if d ~ '^\+[1-9][0-9]{7,14}$' then return d; end if;
  d := replace(d, '+', '');
  if d ~ '^00[1-9][0-9]{7,14}$' then return '+' || substr(d, 3); end if;
  if d ~ '^01[0125][0-9]{8}$'   then return '+20' || substr(d, 2); end if;   -- 01xxxxxxxxx
  if d ~ '^201[0125][0-9]{8}$'  then return '+' || d; end if;               -- 201xxxxxxxxx
  if d ~ '^1[0125][0-9]{8}$'    then return '+20' || d; end if;             -- 1xxxxxxxxx
  raise exception 'invalid_phone' using errcode = '22023';
end $$;

create or replace function public.audit(p_shop uuid, p_action text, p_entity text, p_entity_id text, p_meta jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs(shop_id, actor_user_id, action, entity, entity_id, meta)
  values (p_shop, auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_meta,'{}'::jsonb));
$$;

create or replace function public.random_token(p_bytes int default 18) returns text
language sql volatile set search_path = public, extensions as $$
  select translate(encode(extensions.gen_random_bytes(p_bytes), 'base64'), '+/=', '-_');
$$;

create or replace function public.random_code(p_len int default 6) returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- no 0/O/1/I confusion
  b bytea := extensions.gen_random_bytes(p_len);
  out text := '';
begin
  for i in 0..p_len-1 loop
    out := out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;

create or replace function public.require_active_shop(p_shop uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.shops where id = p_shop and status = 'active') then
    raise exception 'shop_inactive' using errcode = 'P0001';
  end if;
end $$;

-- ---------- Telegram outbox ----------
-- Only QUEUES a message (inside the same transaction as the stamp). The Next.js server sends it
-- through the Telegram Bot API right after the request, and records the real result
-- ('sent' only with a Telegram message id; 'mocked' when no bot token is configured).
create or replace function public.enqueue_message(p_shop uuid, p_customer uuid, p_trigger text, p_vars jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.shop_settings;
  c public.customers;
  id_out uuid;
begin
  select * into s from public.shop_settings where shop_id = p_shop;
  select * into c from public.customers where id = p_customer;
  if s is null or not s.telegram_enabled or c is null or not c.notify_opt_in or c.telegram_chat_id is null then
    return null;
  end if;
  insert into public.telegram_messages(shop_id, customer_id, trigger, language, chat_id, variables)
  values (p_shop, p_customer, p_trigger, s.default_locale, c.telegram_chat_id, coalesce(p_vars, '{}'::jsonb))
  returning id into id_out;
  return id_out;
end $$;

-- Called by the bot webhook (service role) when a customer opens t.me/<bot>?start=c_<card token>
create or replace function public.link_telegram(p_card_token text, p_chat_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k public.cards;
  c public.customers;
  s public.shops;
  lp public.loyalty_programs;
begin
  select * into k from public.cards where token = p_card_token and status = 'active';
  if k is null then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;
  update public.customers set telegram_chat_id = p_chat_id, telegram_linked_at = now(), notify_opt_in = true
   where id = k.customer_id returning * into c;
  select * into s from public.shops where id = k.shop_id;
  select * into lp from public.loyalty_programs where shop_id = k.shop_id and is_active;
  perform public.audit(k.shop_id, 'customer.telegram_linked', 'customer', c.id::text);
  return jsonb_build_object('ok', true, 'first_name', split_part(c.full_name, ' ', 1), 'shop', s.name, 'shop_ar', s.name_ar,
                            'stamps', c.current_stamps, 'required', lp.stamps_required);
end $$;

-- /stop in the bot: opt out of every shop for this chat
create or replace function public.unlink_telegram(p_chat_id bigint) returns int
language sql security definer set search_path = public as $$
  with u as (update public.customers set notify_opt_in = false where telegram_chat_id = p_chat_id returning 1)
  select count(*)::int from u;
$$;

-- ---------- onboarding ----------
create or replace function public.create_shop(p_name text, p_slug text, p_owner_name text,
                                              p_name_ar text default null, p_phone text default null,
                                              p_city text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_shop uuid;
  v_reward uuid;
  v_plan public.plans;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select phone into v_phone from public.users where id = v_uid;
  if v_phone is null then raise exception 'phone_required' using errcode = 'P0001'; end if;

  insert into public.shops(name, name_ar, slug, phone, city, created_by)
  values (trim(p_name), nullif(trim(p_name_ar),''), lower(trim(p_slug)),
          case when p_phone is null or p_phone = '' then null else public.normalize_phone(p_phone) end,
          p_city, v_uid)
  returning id into v_shop;

  insert into public.employees(shop_id, user_id, phone, display_name, role)
  values (v_shop, v_uid, v_phone, coalesce(nullif(trim(p_owner_name),''), 'Owner'), 'owner');

  insert into public.shop_settings(shop_id) values (v_shop);

  insert into public.rewards(shop_id, name, name_ar) values (v_shop, 'Free haircut', 'حلاقة مجانية')
  returning id into v_reward;

  insert into public.loyalty_programs(shop_id, stamps_required, reward_id) values (v_shop, 5, v_reward);

  select * into v_plan from public.plans where is_active order by price_egp asc limit 1;
  if v_plan.id is not null then
    insert into public.subscriptions(shop_id, plan_id, status, amount_egp)
    values (v_shop, v_plan.id, 'trialing', v_plan.price_egp);
  end if;

  perform public.audit(v_shop, 'shop.created', 'shop', v_shop::text, jsonb_build_object('slug', p_slug));
  return v_shop;
end $$;

-- ---------- scanner PIN ----------
create or replace function public.set_scanner_pin(p_shop uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.has_shop_role(p_shop, array['owner','manager']::public.employee_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_pin !~ '^[0-9]{4}$' then raise exception 'invalid_pin' using errcode = '22023'; end if;
  update public.shops set scanner_pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)) where id = p_shop;
  perform public.audit(p_shop, 'scanner.pin_changed', 'shop', p_shop::text);
end $$;

-- Returns true/false. Locks out after 5 failed attempts per user per 15 minutes.
create or replace function public.verify_scanner_pin(p_shop uuid, p_pin text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text;
  v_fails int;
begin
  if not public.is_shop_member(p_shop) then raise exception 'forbidden' using errcode = '42501'; end if;
  select count(*) into v_fails from public.audit_logs
   where shop_id = p_shop and actor_user_id = auth.uid() and action = 'scanner.pin_failed'
     and created_at > now() - interval '15 minutes';
  if v_fails >= 5 then raise exception 'pin_locked' using errcode = 'P0001'; end if;

  select scanner_pin_hash into v_hash from public.shops where id = p_shop;
  if v_hash is null then raise exception 'pin_not_set' using errcode = 'P0001'; end if;
  if p_pin ~ '^[0-9]{4}$' and extensions.crypt(p_pin, v_hash) = v_hash then
    perform public.audit(p_shop, 'scanner.unlocked', 'shop', p_shop::text);
    return true;
  end if;
  perform public.audit(p_shop, 'scanner.pin_failed', 'shop', p_shop::text);
  return false;
end $$;

-- ---------- cards ----------
create or replace function public.generate_cards(p_shop uuid, p_count int, p_batch text default null)
returns table(id uuid, token text, serial text)
language plpgsql security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_base int;
begin
  if not public.has_shop_role(p_shop, array['owner','manager']::public.employee_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_count < 1 or p_count > 500 then raise exception 'invalid_count' using errcode = '22023'; end if;
  perform 1 from public.shops s where s.id = p_shop for update;   -- serialise serial numbering per shop
  select count(*) into v_base from public.cards c where c.shop_id = p_shop;

  return query
  insert into public.cards(shop_id, token, serial, batch_label)
  select p_shop, public.random_token(18), 'BL-' || lpad((v_base + g)::text, 5, '0'), p_batch
  from generate_series(1, p_count) g
  returning cards.id, cards.token, cards.serial;

  perform public.audit(p_shop, 'cards.generated', 'card', null, jsonb_build_object('count', p_count, 'batch', p_batch));
end $$;

-- Staff lookup after a scan. Accepts a raw token or a full /c/<token> URL.
create or replace function public.lookup_card(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_token text := regexp_replace(trim(p_token), '^.*/c/', '');
  k public.cards;
  c public.customers;
  lp public.loyalty_programs;
begin
  select * into k from public.cards where token = v_token;
  if k is null or not public.is_shop_member(k.shop_id) then
    raise exception 'card_not_found' using errcode = 'P0002';
  end if;
  select * into lp from public.loyalty_programs where shop_id = k.shop_id and is_active;
  if k.customer_id is not null then select * into c from public.customers where id = k.customer_id; end if;
  return jsonb_build_object(
    'card', jsonb_build_object('id', k.id, 'serial', k.serial, 'status', k.status, 'token', k.token),
    'customer', case when c is null then null else jsonb_build_object(
        'id', c.id, 'full_name', c.full_name, 'phone', c.phone, 'member_code', c.member_code,
        'current_stamps', c.current_stamps, 'total_visits', c.total_visits,
        'total_redemptions', c.total_redemptions, 'last_visit_at', c.last_visit_at) end,
    'stamps_required', coalesce(lp.stamps_required, 5)
  );
end $$;

-- ---------- customers ----------
create or replace function public.register_customer(p_shop uuid, p_full_name text, p_phone text,
                                                    p_card_token text default null,
                                                    p_referrer text default null,
                                                    p_notify_opt_in boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_phone text := public.normalize_phone(p_phone);
  v_card public.cards;
  v_cust public.customers;
  v_ref public.customers;
  v_code text;
  v_ref_key text;
  v_ref_phone text;
begin
  if not public.is_shop_member(p_shop) then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.require_active_shop(p_shop);
  if char_length(trim(coalesce(p_full_name,''))) < 2 then raise exception 'invalid_name' using errcode = '22023'; end if;

  if exists (select 1 from public.customers where shop_id = p_shop and phone = v_phone) then
    raise exception 'customer_exists' using errcode = '23505';
  end if;

  if p_card_token is not null then
    select * into v_card from public.cards
     where token = regexp_replace(trim(p_card_token), '^.*/c/', '') and shop_id = p_shop
     for update;
    if v_card is null then raise exception 'card_not_found' using errcode = 'P0002'; end if;
    if v_card.status <> 'unassigned' then raise exception 'card_not_available' using errcode = 'P0001'; end if;
  end if;

  -- referrer may be given as phone, member code, or printed card serial
  if p_referrer is not null and trim(p_referrer) <> '' then
    v_ref_key := upper(trim(p_referrer));
    begin
      v_ref_phone := public.normalize_phone(v_ref_key);
    exception when others then
      v_ref_phone := null;
    end;
    select * into v_ref from public.customers
     where shop_id = p_shop and (member_code = v_ref_key or phone = v_ref_phone)
     limit 1;
    if v_ref is null then
      select cu.* into v_ref from public.cards k join public.customers cu on cu.id = k.customer_id
       where k.shop_id = p_shop and k.serial = v_ref_key limit 1;
    end if;
    if v_ref is null then raise exception 'referrer_not_found' using errcode = 'P0002'; end if;
  end if;

  loop
    v_code := public.random_code(6);
    exit when not exists (select 1 from public.customers where shop_id = p_shop and member_code = v_code);
  end loop;

  insert into public.customers(shop_id, full_name, phone, member_code, notify_opt_in, referred_by_customer_id)
  values (p_shop, trim(p_full_name), v_phone, v_code, coalesce(p_notify_opt_in, true), v_ref.id)
  returning * into v_cust;

  if v_card.id is not null then
    update public.cards set status = 'active', customer_id = v_cust.id, activated_at = now() where id = v_card.id;
  end if;

  if v_ref.id is not null then
    insert into public.referrals(shop_id, referrer_customer_id, referred_customer_id) values (p_shop, v_ref.id, v_cust.id);
  end if;

  perform public.audit(p_shop, 'customer.registered', 'customer', v_cust.id::text,
                       jsonb_build_object('card', v_card.serial, 'referrer', v_ref.id));
  return jsonb_build_object('id', v_cust.id, 'full_name', v_cust.full_name, 'member_code', v_cust.member_code,
                            'card_serial', v_card.serial, 'referred_by', v_ref.id);
end $$;

-- ---------- stamps (the core transaction) ----------
-- Identify customer by card token OR customer id. Idempotent on p_idempotency_key.
create or replace function public.add_stamp(p_card_token text default null, p_customer_id uuid default null,
                                            p_idempotency_key text default null, p_source public.visit_source default 'scan')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_card public.cards;
  v_cust public.customers;
  v_lp   public.loyalty_programs;
  v_prev public.visits;
  v_visit uuid;
  v_emp uuid;
  v_ref public.referrals;
  v_referrer public.customers;
  v_ref_qualified boolean := false;
  v_wait int;
begin
  if p_source not in ('scan','manual') then raise exception 'invalid_source' using errcode = '22023'; end if;

  -- idempotent replay: same key → same answer, no second stamp
  if p_idempotency_key is not null then
    select * into v_prev from public.visits where idempotency_key = p_idempotency_key;
    if v_prev.id is not null then
      if not public.is_shop_member(v_prev.shop_id) then raise exception 'forbidden' using errcode = '42501'; end if;
      select * into v_cust from public.customers where id = v_prev.customer_id;
      select * into v_lp from public.loyalty_programs where shop_id = v_cust.shop_id and is_active;
      return jsonb_build_object('replayed', true, 'visit_id', v_prev.id, 'customer_id', v_cust.id,
        'full_name', v_cust.full_name, 'current_stamps', v_cust.current_stamps,
        'stamps_required', v_lp.stamps_required, 'reward_ready', v_cust.current_stamps >= v_lp.stamps_required);
    end if;
  end if;

  if p_card_token is not null then
    select * into v_card from public.cards where token = regexp_replace(trim(p_card_token), '^.*/c/', '');
    if v_card is null then raise exception 'card_not_found' using errcode = 'P0002'; end if;
    if v_card.status = 'unassigned' then raise exception 'card_unassigned' using errcode = 'P0001'; end if;
    if v_card.status <> 'active' then raise exception 'card_inactive' using errcode = 'P0001'; end if;
    p_customer_id := v_card.customer_id;
  end if;
  if p_customer_id is null then raise exception 'customer_required' using errcode = '22023'; end if;

  -- row lock serialises concurrent scans of the same customer
  select * into v_cust from public.customers where id = p_customer_id for update;
  if v_cust is null or not public.is_shop_member(v_cust.shop_id) then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;
  perform public.require_active_shop(v_cust.shop_id);
  select * into v_lp from public.loyalty_programs where shop_id = v_cust.shop_id and is_active;
  if v_lp is null then raise exception 'no_active_program' using errcode = 'P0001'; end if;

  -- accidental double-scan guard
  if v_cust.last_visit_at is not null and v_lp.duplicate_window_seconds > 0
     and v_cust.last_visit_at > now() - make_interval(secs => v_lp.duplicate_window_seconds) then
    v_wait := ceil(extract(epoch from (v_cust.last_visit_at + make_interval(secs => v_lp.duplicate_window_seconds) - now())));
    raise exception 'duplicate_scan' using errcode = 'P0001', detail = v_wait::text;
  end if;

  v_emp := public.current_employee_id(v_cust.shop_id);

  insert into public.visits(shop_id, customer_id, card_id, employee_id, stamps_added, source, idempotency_key)
  values (v_cust.shop_id, v_cust.id, v_card.id, v_emp, 1, p_source, p_idempotency_key)
  returning id into v_visit;

  update public.customers
     set current_stamps = current_stamps + 1, total_visits = total_visits + 1, last_visit_at = now()
   where id = v_cust.id
  returning * into v_cust;

  -- referral qualifies on the referred customer's FIRST stamp
  if v_cust.total_visits = 1 then
    select * into v_ref from public.referrals where referred_customer_id = v_cust.id and status = 'pending' for update;
    if v_ref.id is not null and v_lp.referral_bonus_stamps > 0 then
      update public.customers set current_stamps = current_stamps + v_lp.referral_bonus_stamps
       where id = v_ref.referrer_customer_id returning * into v_referrer;
      insert into public.visits(shop_id, customer_id, employee_id, stamps_added, source)
      values (v_cust.shop_id, v_ref.referrer_customer_id, v_emp, v_lp.referral_bonus_stamps, 'referral_bonus');
      update public.referrals set status = 'qualified', bonus_stamps = v_lp.referral_bonus_stamps, qualified_at = now()
       where id = v_ref.id;
      perform public.enqueue_message(v_cust.shop_id, v_referrer.id, 'referral_bonus',
        jsonb_build_object('name', split_part(v_referrer.full_name,' ',1), 'friend', split_part(v_cust.full_name,' ',1), 'bonus', v_lp.referral_bonus_stamps, 'stamps', v_referrer.current_stamps, 'required', v_lp.stamps_required));
      v_ref_qualified := true;
    end if;
  end if;

  perform public.enqueue_message(v_cust.shop_id, v_cust.id, 'stamp',
    jsonb_build_object('name', split_part(v_cust.full_name,' ',1), 'stamps', v_cust.current_stamps, 'required', v_lp.stamps_required));
  perform public.audit(v_cust.shop_id, 'stamp.added', 'customer', v_cust.id::text,
                       jsonb_build_object('visit_id', v_visit, 'stamps', v_cust.current_stamps, 'source', p_source));

  return jsonb_build_object('replayed', false, 'visit_id', v_visit, 'customer_id', v_cust.id,
    'full_name', v_cust.full_name, 'current_stamps', v_cust.current_stamps,
    'stamps_required', v_lp.stamps_required, 'reward_ready', v_cust.current_stamps >= v_lp.stamps_required,
    'referral_qualified', v_ref_qualified);
end $$;

-- ---------- redemption ----------
create or replace function public.redeem_reward(p_customer_id uuid, p_idempotency_key text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cust public.customers;
  v_lp public.loyalty_programs;
  v_prev public.redemptions;
  v_id uuid;
begin
  if p_idempotency_key is not null then
    select * into v_prev from public.redemptions where idempotency_key = p_idempotency_key;
    if v_prev.id is not null then
      if not public.is_shop_member(v_prev.shop_id) then raise exception 'forbidden' using errcode = '42501'; end if;
      select * into v_cust from public.customers where id = v_prev.customer_id;
      return jsonb_build_object('replayed', true, 'redemption_id', v_prev.id, 'current_stamps', v_cust.current_stamps,
                                'cycle_number', v_prev.cycle_number);
    end if;
  end if;

  select * into v_cust from public.customers where id = p_customer_id for update;
  if v_cust is null or not public.is_shop_member(v_cust.shop_id) then
    raise exception 'customer_not_found' using errcode = 'P0002';
  end if;
  perform public.require_active_shop(v_cust.shop_id);
  select * into v_lp from public.loyalty_programs where shop_id = v_cust.shop_id and is_active;
  if v_cust.current_stamps < v_lp.stamps_required then
    raise exception 'not_enough_stamps' using errcode = 'P0001',
      detail = (v_lp.stamps_required - v_cust.current_stamps)::text;
  end if;

  insert into public.redemptions(shop_id, customer_id, reward_id, employee_id, stamps_spent, cycle_number, idempotency_key)
  values (v_cust.shop_id, v_cust.id, v_lp.reward_id, public.current_employee_id(v_cust.shop_id),
          v_lp.stamps_required, v_cust.total_redemptions + 1, p_idempotency_key)
  returning id into v_id;

  -- loyalty cycle resets: spend exactly one cycle, keep any surplus (e.g. referral bonus)
  update public.customers
     set current_stamps = current_stamps - v_lp.stamps_required, total_redemptions = total_redemptions + 1
   where id = v_cust.id returning * into v_cust;

  perform public.enqueue_message(v_cust.shop_id, v_cust.id, 'reward_redeemed',
    jsonb_build_object('name', split_part(v_cust.full_name,' ',1), 'stamps', v_cust.current_stamps, 'required', v_lp.stamps_required));
  perform public.audit(v_cust.shop_id, 'reward.redeemed', 'customer', v_cust.id::text,
                       jsonb_build_object('redemption_id', v_id, 'cycle', v_cust.total_redemptions));
  return jsonb_build_object('replayed', false, 'redemption_id', v_id, 'current_stamps', v_cust.current_stamps,
                            'cycle_number', v_cust.total_redemptions);
end $$;

-- ---------- card lifecycle ----------
create or replace function public.replace_card(p_old_card_id uuid, p_new_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_old public.cards;
  v_new public.cards;
begin
  select * into v_old from public.cards where id = p_old_card_id for update;
  if v_old is null or not public.is_shop_member(v_old.shop_id) then raise exception 'card_not_found' using errcode = 'P0002'; end if;
  if v_old.status <> 'active' then raise exception 'card_inactive' using errcode = 'P0001'; end if;
  select * into v_new from public.cards
   where token = regexp_replace(trim(p_new_token), '^.*/c/', '') and shop_id = v_old.shop_id for update;
  if v_new is null then raise exception 'card_not_found' using errcode = 'P0002'; end if;
  if v_new.status <> 'unassigned' then raise exception 'card_not_available' using errcode = 'P0001'; end if;

  update public.cards set status = 'replaced', replaced_by_card_id = v_new.id, deactivated_at = now() where id = v_old.id;
  update public.cards set status = 'active', customer_id = v_old.customer_id, activated_at = now() where id = v_new.id;
  perform public.audit(v_old.shop_id, 'card.replaced', 'card', v_old.id::text, jsonb_build_object('new', v_new.serial));
  return jsonb_build_object('old_serial', v_old.serial, 'new_serial', v_new.serial);
end $$;

create or replace function public.deactivate_card(p_card_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.cards;
begin
  select * into v from public.cards where id = p_card_id for update;
  if v is null or not public.has_shop_role(v.shop_id, array['owner','manager']::public.employee_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.cards set status = 'deactivated', deactivated_at = now() where id = p_card_id;
  perform public.audit(v.shop_id, 'card.deactivated', 'card', p_card_id::text);
end $$;

-- ---------- public customer page (anon-callable, minimal data) ----------
create or replace function public.get_public_card(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k public.cards;
  s public.shops;
  st public.shop_settings;
  c public.customers;
  lp public.loyalty_programs;
  rw public.rewards;
begin
  if p_token !~ '^[A-Za-z0-9_-]{20,64}$' then return jsonb_build_object('status', 'not_found'); end if;
  select * into k from public.cards where token = p_token;
  if k is null then return jsonb_build_object('status', 'not_found'); end if;
  select * into s from public.shops where id = k.shop_id;
  select * into st from public.shop_settings where shop_id = k.shop_id;
  select * into lp from public.loyalty_programs where shop_id = k.shop_id and is_active;
  select * into rw from public.rewards where id = lp.reward_id;

  if k.status <> 'active' then
    return jsonb_build_object('status', k.status, 'shop', jsonb_build_object('name', s.name, 'name_ar', s.name_ar,
           'logo_url', s.logo_url, 'brand_color', st.brand_color));
  end if;
  select * into c from public.customers where id = k.customer_id;
  return jsonb_build_object(
    'status', 'active',
    'shop', jsonb_build_object('name', s.name, 'name_ar', s.name_ar, 'logo_url', s.logo_url,
                               'brand_color', st.brand_color, 'phone', s.phone),
    'customer', jsonb_build_object('first_name', split_part(c.full_name, ' ', 1), 'member_code', c.member_code,
                                   'current_stamps', c.current_stamps, 'total_visits', c.total_visits,
                                   'total_redemptions', c.total_redemptions,
                                   'telegram_linked', c.telegram_chat_id is not null and c.notify_opt_in),
    'program', jsonb_build_object('stamps_required', lp.stamps_required, 'referral_bonus_stamps', lp.referral_bonus_stamps,
                                  'reward_name', rw.name, 'reward_name_ar', rw.name_ar),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('at', v.created_at, 'stamps', v.stamps_added, 'source', v.source)
                                         order by v.created_at desc)
                        from (select * from public.visits where customer_id = c.id order by created_at desc limit 12) v), '[]'::jsonb),
    'referrals_qualified', (select count(*) from public.referrals where referrer_customer_id = c.id and status = 'qualified')
  );
end $$;

-- ---------- dashboards ----------
create or replace function public.shop_dashboard_stats(p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tz text;
begin
  if not (public.is_shop_member(p_shop) or public.is_super_admin()) then raise exception 'forbidden' using errcode = '42501'; end if;
  select coalesce(timezone, 'Africa/Cairo') into tz from public.shop_settings where shop_id = p_shop;
  tz := coalesce(tz, 'Africa/Cairo');
  return jsonb_build_object(
    'total_customers', (select count(*) from public.customers where shop_id = p_shop),
    'today_visits',    (select count(*) from public.visits where shop_id = p_shop and source in ('scan','manual')
                          and (created_at at time zone tz)::date = (now() at time zone tz)::date),
    'total_stamps',    (select coalesce(sum(stamps_added),0) from public.visits where shop_id = p_shop),
    'total_redemptions', (select count(*) from public.redemptions where shop_id = p_shop),
    'rewards_ready',   (select count(*) from public.customers c join public.loyalty_programs lp
                          on lp.shop_id = c.shop_id and lp.is_active
                          where c.shop_id = p_shop and c.current_stamps >= lp.stamps_required),
    'active_cards',    (select count(*) from public.cards where shop_id = p_shop and status = 'active'),
    'unassigned_cards',(select count(*) from public.cards where shop_id = p_shop and status = 'unassigned'),
    'inactive_30d',    (select count(*) from public.customers where shop_id = p_shop and last_visit_at < now() - interval '30 days'),
    'qualified_referrals', (select count(*) from public.referrals where shop_id = p_shop and status = 'qualified'),
    'series', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'visits', coalesce(n,0)) order by d), '[]'::jsonb)
               from generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day') d
               left join (select (created_at at time zone tz)::date dd, count(*) n from public.visits
                          where shop_id = p_shop and source in ('scan','manual')
                            and created_at > now() - interval '15 days' group by 1) x on x.dd = d::date),
    'top_referrers', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                        select c.full_name, count(*) qualified from public.referrals r
                        join public.customers c on c.id = r.referrer_customer_id
                        where r.shop_id = p_shop and r.status = 'qualified'
                        group by c.full_name order by 2 desc limit 5) t)
  );
end $$;

create or replace function public.platform_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'total_shops',     (select count(*) from public.shops),
    'active_shops',    (select count(*) from public.shops where status = 'active'),
    'inactive_shops',  (select count(*) from public.shops where status <> 'active'),
    'total_customers', (select count(*) from public.customers),
    'total_scans',     (select count(*) from public.visits where source in ('scan','manual')),
    'total_redemptions', (select count(*) from public.redemptions),
    'mrr_egp',         (select coalesce(sum(amount_egp),0) from public.subscriptions where status = 'active'),
    'messages_sent_30d', (select count(*) from public.telegram_messages where status = 'sent'
                            and created_at > now() - interval '30 days')
  );
end $$;

create or replace function public.admin_set_shop_status(p_shop uuid, p_status public.shop_status) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.shops set status = p_status where id = p_shop;
  perform public.audit(p_shop, 'admin.shop_status', 'shop', p_shop::text, jsonb_build_object('status', p_status));
end $$;

-- ---------- automation: 30-day return reminders (service role / cron only) ----------
create or replace function public.enqueue_inactivity_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select c.id, c.shop_id, c.full_name, c.current_stamps, lp.stamps_required
    from public.customers c
    join public.shops s on s.id = c.shop_id and s.status = 'active'
    join public.shop_settings st on st.shop_id = c.shop_id and st.telegram_enabled
    join public.loyalty_programs lp on lp.shop_id = c.shop_id and lp.is_active
    where c.notify_opt_in and c.telegram_chat_id is not null
      and c.last_visit_at < now() - make_interval(days => st.reminder_after_days)
      and (c.last_reminder_at is null or c.last_reminder_at < c.last_visit_at)   -- one reminder per absence
    for update of c skip locked
  loop
    if public.enqueue_message(r.shop_id, r.id, 'return_reminder',
         jsonb_build_object('name', split_part(r.full_name,' ',1), 'stamps', r.current_stamps, 'required', r.stamps_required)) is not null then
      update public.customers set last_reminder_at = now() where id = r.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- auth → profile sync, employee invite linking ----------
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text;
begin
  v_phone := nullif(coalesce(nullif(new.phone, ''), new.raw_user_meta_data->>'phone'), '');
  if v_phone is not null and left(v_phone, 1) <> '+' then v_phone := '+' || v_phone; end if;
  insert into public.users(id, phone, full_name) values (new.id, v_phone, new.raw_user_meta_data->>'full_name')
  on conflict (id) do nothing;
  if v_phone is not null then
    update public.employees set user_id = new.id where phone = v_phone and user_id is null;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- ---------- privileges ----------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_public_card(text) to anon, authenticated;
grant execute on function
  public.is_super_admin(), public.has_shop_role(uuid, public.employee_role[]), public.is_shop_member(uuid),
  public.normalize_phone(text),
  public.create_shop(text, text, text, text, text, text),
  public.set_scanner_pin(uuid, text), public.verify_scanner_pin(uuid, text),
  public.generate_cards(uuid, int, text), public.lookup_card(text),
  public.register_customer(uuid, text, text, text, text, boolean),
  public.add_stamp(text, uuid, text, public.visit_source), public.redeem_reward(uuid, text),
  public.replace_card(uuid, text), public.deactivate_card(uuid),
  public.shop_dashboard_stats(uuid), public.platform_stats(), public.admin_set_shop_status(uuid, public.shop_status)
to authenticated;
-- internal helpers stay callable only by definer functions / service role
revoke execute on function public.enqueue_message(uuid, uuid, text, jsonb), public.enqueue_inactivity_reminders(),
  public.link_telegram(text, bigint), public.unlink_telegram(bigint),
  public.audit(uuid, text, text, text, jsonb), public.current_employee_id(uuid), public.require_active_shop(uuid)
from authenticated;

-- ===== 20261219000003_rls.sql =====
-- ============================================================================
-- BarberLoop — 0003 Row Level Security
-- Principle: read = shop members; config writes = owner/manager;
-- loyalty mutations (visits, redemptions, cards, referrals) = RPC only.
-- Super admins can read/manage everything.
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array['plans','users','shops','shop_settings','employees','rewards','loyalty_programs',
    'customers','cards','visits','redemptions','referrals','subscriptions','telegram_messages',
    'telegram_login_requests','notifications','audit_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin())',
                   t || '_super_admin_all', t);
  end loop;
end $$;

-- Anonymous users get nothing from tables; the customer page uses get_public_card().
revoke all on all tables in schema public from anon;

-- ---------- plans ----------
create policy plans_read on public.plans for select to authenticated using (is_active);

-- ---------- users ----------
create policy users_self_read   on public.users for select to authenticated using (id = auth.uid());
create policy users_self_update on public.users for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.users from authenticated;
grant  update (full_name, locale) on public.users to authenticated;     -- platform_role is not self-editable

-- ---------- shops ----------
create policy shops_member_read on public.shops for select to authenticated using (public.is_shop_member(id));
create policy shops_owner_update on public.shops for update to authenticated
  using (public.has_shop_role(id, array['owner']::public.employee_role[]))
  with check (public.has_shop_role(id, array['owner']::public.employee_role[]));
revoke select, update on public.shops from authenticated;
grant select (id, name, name_ar, slug, logo_url, phone, city, address, status, created_at, updated_at) on public.shops to authenticated;
grant update (name, name_ar, logo_url, phone, city, address) on public.shops to authenticated;   -- status/pin via RPC only

-- ---------- shop_settings ----------
create policy settings_mgr_read on public.shop_settings for select to authenticated
  using (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]));
create policy settings_mgr_update on public.shop_settings for update to authenticated
  using (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]))
  with check (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]));

-- ---------- employees ----------
create policy employees_member_read on public.employees for select to authenticated using (public.is_shop_member(shop_id));
create policy employees_mgr_insert on public.employees for insert to authenticated
  with check (public.has_shop_role(shop_id, array['owner']::public.employee_role[])
              or (public.has_shop_role(shop_id, array['manager']::public.employee_role[]) and role = 'barber'));
create policy employees_mgr_update on public.employees for update to authenticated
  using (public.has_shop_role(shop_id, array['owner']::public.employee_role[])
         or (public.has_shop_role(shop_id, array['manager']::public.employee_role[]) and role = 'barber'))
  with check (public.has_shop_role(shop_id, array['owner']::public.employee_role[])
              or (public.has_shop_role(shop_id, array['manager']::public.employee_role[]) and role = 'barber'));
create policy employees_owner_delete on public.employees for delete to authenticated
  using (public.has_shop_role(shop_id, array['owner']::public.employee_role[]) and user_id is distinct from auth.uid());
revoke update on public.employees from authenticated;
grant update (display_name, role, is_active) on public.employees to authenticated;

-- ---------- rewards & loyalty_programs ----------
create policy rewards_member_read on public.rewards for select to authenticated using (public.is_shop_member(shop_id));
create policy rewards_mgr_write on public.rewards for all to authenticated
  using (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]))
  with check (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]));

create policy loyalty_member_read on public.loyalty_programs for select to authenticated using (public.is_shop_member(shop_id));
create policy loyalty_mgr_update on public.loyalty_programs for update to authenticated
  using (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]))
  with check (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]));
revoke update on public.loyalty_programs from authenticated;
grant update (stamps_required, reward_id, referral_bonus_stamps, duplicate_window_seconds) on public.loyalty_programs to authenticated;

-- ---------- customers ----------
create policy customers_member_read on public.customers for select to authenticated using (public.is_shop_member(shop_id));
create policy customers_member_update on public.customers for update to authenticated
  using (public.is_shop_member(shop_id)) with check (public.is_shop_member(shop_id));
create policy customers_owner_delete on public.customers for delete to authenticated
  using (public.has_shop_role(shop_id, array['owner']::public.employee_role[]));
revoke insert, update on public.customers from authenticated;
grant update (full_name, notify_opt_in, notes) on public.customers to authenticated;   -- stamps never directly editable

-- ---------- read-only (mutated via RPC) ----------
create policy cards_member_read       on public.cards       for select to authenticated using (public.is_shop_member(shop_id));
create policy visits_member_read      on public.visits      for select to authenticated using (public.is_shop_member(shop_id));
create policy redemptions_member_read on public.redemptions for select to authenticated using (public.is_shop_member(shop_id));
create policy referrals_member_read   on public.referrals   for select to authenticated using (public.is_shop_member(shop_id));
revoke insert, update, delete on public.cards, public.visits, public.redemptions, public.referrals from authenticated;
-- super admins mutate those through RPCs as well
grant select on public.cards, public.visits, public.redemptions, public.referrals to authenticated;

-- ---------- subscriptions ----------
create policy subs_owner_read on public.subscriptions for select to authenticated
  using (public.has_shop_role(shop_id, array['owner']::public.employee_role[]));

-- ---------- telegram_messages ----------
create policy tg_mgr_read on public.telegram_messages for select to authenticated
  using (public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[]));
revoke insert, update, delete on public.telegram_messages from authenticated;

-- ---------- telegram_login_requests: server (service role) only ----------
revoke all on public.telegram_login_requests from authenticated, anon;

-- ---------- notifications ----------
create policy notif_read on public.notifications for select to authenticated
  using (user_id = auth.uid() or (user_id is null and public.has_shop_role(shop_id, array['owner','manager']::public.employee_role[])));
create policy notif_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------- audit_logs (append-only, owners read) ----------
create policy audit_owner_read on public.audit_logs for select to authenticated
  using (public.has_shop_role(shop_id, array['owner']::public.employee_role[]));
revoke insert, update, delete on public.audit_logs from authenticated;

-- ===== 20261219000004_plans.sql =====
-- ============================================================================
-- BarberLoop — 0004 default plans (EGP), editable later from the Super Admin dashboard
-- ============================================================================
insert into public.plans(code, name, name_ar, price_egp, setup_fee_egp, max_employees, telegram_enabled) values
  ('starter', 'Starter', 'الأساسية', 450, 300, 3,  true),
  ('pro',     'Pro',     'الاحترافية', 600, 300, 10, true)
on conflict (code) do nothing;
