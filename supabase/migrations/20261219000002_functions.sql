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
