-- Dispatch board (driver system, stage 1)
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste this file > Run.
-- Safe to run again: every statement checks whether its object already exists.

-- 1. Staff: only people listed here can see or change dispatch data.
create table if not exists public.staff (
  email text primary key,
  name text,
  created_at timestamptz not null default now()
);

-- True when the signed-in person's email is in the staff table.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- 2. Drivers
create table if not exists public.drivers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  usual_bus text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Jobs
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  job_date date not null,
  pickup_time time not null,
  return_time time,
  trip_type text not null default 'one_way' check (trip_type in ('one_way', 'return', 'charter')),
  pax integer,
  customer text,
  pickup_name text,
  pickup_address text,
  pickup_postal text,
  dropoff_name text,
  dropoff_address text,
  dropoff_postal text,
  contact_name text,
  contact_phone text,
  bus text,
  notes text,
  driver_id uuid references public.drivers (id) on delete set null,
  -- What the driver was last sent, so later edits show up as "changed".
  sent_at timestamptz,
  sent_snapshot jsonb,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  -- Drivers who still need to be told a job is off (driver swapped, or job cancelled).
  notify_queue jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jobs_job_date_idx on public.jobs (job_date);
create index if not exists jobs_driver_id_idx on public.jobs (driver_id);

-- 4. Row-level security: staff only. Nobody else, signed in or not, can read or write.
alter table public.staff enable row level security;
alter table public.drivers enable row level security;
alter table public.jobs enable row level security;

drop policy if exists "staff read staff" on public.staff;
create policy "staff read staff" on public.staff
  for select to authenticated using (public.is_staff());

drop policy if exists "staff manage drivers" on public.drivers;
create policy "staff manage drivers" on public.drivers
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "staff manage jobs" on public.jobs;
create policy "staff manage jobs" on public.jobs
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

revoke all on public.staff, public.drivers, public.jobs from anon;
grant select on public.staff to authenticated;
grant select, insert, update, delete on public.drivers, public.jobs to authenticated;

-- 5. Add yourself and your office staff (one line each), then create their
--    logins under Authentication > Users > Add user, with the same email.
-- insert into public.staff (email, name) values ('you@example.com', 'Your name');
