-- Automatic WhatsApp (driver system stage 2). Prepared 11 Dec 2026, switched OFF until the owner turns it on.
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- Needs 20261204_dispatch_board.sql first (it creates public.is_staff()).

-- 1. Settings: one row. auto_on is the master switch.
create table if not exists public.wa_settings (
  id integer primary key default 1 check (id = 1),
  auto_on boolean not null default false,
  day_start integer not null default 7 check (day_start between 0 and 23),
  day_end integer not null default 18 check (day_end between 1 and 24),
  owner_phone text,
  ops_phones text[] not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.wa_settings (id) values (1) on conflict (id) do nothing;

-- 2. Every message sent or received, so staff can see what happened and nothing is sent twice.
create table if not exists public.wa_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  direction text not null check (direction in ('out', 'in')),
  phone text,
  driver_id uuid references public.drivers (id) on delete set null,
  kind text,
  ref text,
  dedupe text unique,
  wa_id text,
  status text,
  detail jsonb
);
create index if not exists wa_log_created_idx on public.wa_log (created_at desc);
create index if not exists wa_log_wa_id_idx on public.wa_log (wa_id);

alter table public.wa_settings enable row level security;
alter table public.wa_log enable row level security;

drop policy if exists "staff manage wa settings" on public.wa_settings;
create policy "staff manage wa settings" on public.wa_settings
  for all to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists "staff read wa log" on public.wa_log;
create policy "staff read wa log" on public.wa_log
  for select to authenticated using (public.is_staff());

revoke all on public.wa_settings, public.wa_log from anon;
grant select, insert, update on public.wa_settings to authenticated;
grant select on public.wa_log to authenticated;
-- The website's server writes the log and the drivers' replies with the service-role key (never sent to browsers).

-- 3. The 5-minute timer. Run this part ONLY after the site is merged and live, and CRON_SECRET is set in Vercel.
--    Replace the two values in <...> first. Supabase: Database > Extensions: turn on pg_cron and pg_net.
-- select cron.schedule(
--   'whatsapp-tick',
--   '*/5 * * * *',
--   $$ select net.http_post(
--        url := 'https://<your live site>/api/whatsapp/tick',
--        headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET value>')
--      ); $$
-- );
-- To stop it: select cron.unschedule('whatsapp-tick');
