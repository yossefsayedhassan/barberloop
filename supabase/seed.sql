-- Local demo data (supabase db reset runs this after migrations).
-- Sign in locally with 01000000001 / OTP 123456 (owner) — see config.toml [auth.sms.test_otp].
insert into auth.users (id, phone, aud, role, instance_id, phone_confirmed_at)
values ('11111111-1111-1111-1111-111111111111', '201000000001', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000', now())
on conflict do nothing;
update public.users set full_name = 'Demo Owner' where id = '11111111-1111-1111-1111-111111111111';

-- To make yourself platform super admin after first login:
--   update public.users set platform_role = 'super_admin' where phone = '+20XXXXXXXXXX';
