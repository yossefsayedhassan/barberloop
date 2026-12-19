-- ============================================================================
-- BarberLoop — 0004 default plans (EGP), editable later from the Super Admin dashboard
-- ============================================================================
insert into public.plans(code, name, name_ar, price_egp, setup_fee_egp, max_employees, telegram_enabled) values
  ('starter', 'Starter', 'الأساسية', 450, 300, 3,  true),
  ('pro',     'Pro',     'الاحترافية', 600, 300, 10, true)
on conflict (code) do nothing;
