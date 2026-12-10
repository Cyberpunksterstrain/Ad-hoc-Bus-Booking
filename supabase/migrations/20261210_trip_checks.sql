-- Trip check-ins: "on the way" and "passengers on board" for each trip on each day.
-- One row per trip run. key = "job:<job id>:<start minutes>" or "route:<route id>#<leg>:<date>".
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- Needs 20261204_dispatch_board.sql first (it creates public.is_staff()).

create table if not exists public.trip_checks (
  key text primary key,
  run_date date not null,
  driver_id uuid references public.drivers (id) on delete set null,
  on_way_at timestamptz,
  onboard_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists trip_checks_run_date_idx on public.trip_checks (run_date);

alter table public.trip_checks enable row level security;

drop policy if exists "staff manage trip checks" on public.trip_checks;
create policy "staff manage trip checks" on public.trip_checks
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.trip_checks from anon;
grant select, insert, update, delete on public.trip_checks to authenticated;
