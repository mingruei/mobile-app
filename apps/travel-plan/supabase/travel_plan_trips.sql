-- Travel Plan — SYSTEM / built-in Supabase project only.
-- End users should sync with JSON export/import; they do not run this SQL.
-- Maintainers: apply once on the shared project, then enable Anonymous sign-ins.

create table if not exists public.travel_plan_trips (
  id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, id)
);

create index if not exists travel_plan_trips_user_updated_idx
  on public.travel_plan_trips (user_id, updated_at desc);

alter table public.travel_plan_trips enable row level security;

drop policy if exists "travel_plan_trips_select_own" on public.travel_plan_trips;
create policy "travel_plan_trips_select_own"
  on public.travel_plan_trips
  for select
  using (auth.uid() = user_id);

drop policy if exists "travel_plan_trips_insert_own" on public.travel_plan_trips;
create policy "travel_plan_trips_insert_own"
  on public.travel_plan_trips
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "travel_plan_trips_update_own" on public.travel_plan_trips;
create policy "travel_plan_trips_update_own"
  on public.travel_plan_trips
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "travel_plan_trips_delete_own" on public.travel_plan_trips;
create policy "travel_plan_trips_delete_own"
  on public.travel_plan_trips
  for delete
  using (auth.uid() = user_id);
