-- Fixed routes, buses and map places (driver system: route map)
-- Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- Needs 20261204_dispatch_board.sql first (it creates public.is_staff()).

-- Buses. "parks_postal" is where an idle bus is shown on the map (for example the driver's home area).
create table if not exists public.buses (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,
  seats integer,
  parks_postal text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Map positions for places, found once and reused. key = postal code, or "name, address" when there is none.
create table if not exists public.places (
  key text primary key,
  lat double precision not null,
  lng double precision not null,
  label text,
  source text,
  updated_at timestamptz not null default now()
);

-- Fixed routes. legs = [{ "time": "06:45", "stops": [{ "name", "address", "postal" }, ...] }, ...]
-- days: 0 = Sunday ... 6 = Saturday.
create table if not exists public.routes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  customer text,
  driver_id uuid references public.drivers (id) on delete set null,
  bus text,
  days integer[] not null default '{1,2,3,4,5}',
  legs jsonb not null default '[]'::jsonb,
  off_dates date[] not null default '{}',
  starts_on date,
  ends_on date,
  notes text,
  active boolean not null default true,
  sent_at timestamptz,
  sent_snapshot jsonb,
  confirmed_at timestamptz,
  notify_queue jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists routes_driver_id_idx on public.routes (driver_id);

alter table public.buses enable row level security;
alter table public.places enable row level security;
alter table public.routes enable row level security;

drop policy if exists "staff manage buses" on public.buses;
create policy "staff manage buses" on public.buses
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff manage places" on public.places;
create policy "staff manage places" on public.places
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff manage routes" on public.routes;
create policy "staff manage routes" on public.routes
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.buses, public.places, public.routes from anon;
grant select, insert, update, delete on public.buses, public.places, public.routes to authenticated;
