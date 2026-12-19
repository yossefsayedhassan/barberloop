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
