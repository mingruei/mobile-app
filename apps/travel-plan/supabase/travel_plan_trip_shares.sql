-- Travel Plan — SYSTEM Supabase: share one trip via checksum.
-- End users never run this; maintainers apply on the shared project.
-- Also enable Authentication → Providers → Anonymous.
-- Shares expire after expired_dt (default 72h via p_ttl_hours).
-- With App「雲端同步」, clients pass TTL until trip endDate and may reuse the
-- same checksum key so the share link stays valid while payload updates.
--
-- IMPORTANT: Re-run this whole script in the Supabase SQL editor after edits.
-- Return type is jsonb (not RETURNS TABLE) to avoid "checksum is ambiguous".

create table if not exists public.travel_plan_trip_shares (
  checksum text primary key,
  uploader_id uuid not null references auth.users (id) on delete cascade,
  trip_id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  expired_dt timestamptz not null
);

-- Migrate older installs that used expires_at / nullable expiry.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'travel_plan_trip_shares'
      and column_name = 'expires_at'
  ) and not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'travel_plan_trip_shares'
      and column_name = 'expired_dt'
  ) then
    alter table public.travel_plan_trip_shares rename column expires_at to expired_dt;
  end if;
end $$;

alter table public.travel_plan_trip_shares
  add column if not exists expired_dt timestamptz;

update public.travel_plan_trip_shares
set expired_dt = created_at + interval '72 hours'
where expired_dt is null;

alter table public.travel_plan_trip_shares
  alter column expired_dt set not null;

create index if not exists travel_plan_trip_shares_created_idx
  on public.travel_plan_trip_shares (created_at desc);

create index if not exists travel_plan_trip_shares_expired_idx
  on public.travel_plan_trip_shares (expired_dt);

alter table public.travel_plan_trip_shares enable row level security;

-- Block table-wide listing; reads go through fetch_trip_share().
drop policy if exists "travel_plan_trip_shares_no_select" on public.travel_plan_trip_shares;
create policy "travel_plan_trip_shares_no_select"
  on public.travel_plan_trip_shares
  for select
  using (false);

drop policy if exists "travel_plan_trip_shares_insert_own" on public.travel_plan_trip_shares;
create policy "travel_plan_trip_shares_insert_own"
  on public.travel_plan_trip_shares
  for insert
  with check (auth.uid() = uploader_id);

drop policy if exists "travel_plan_trip_shares_update_own" on public.travel_plan_trip_shares;
create policy "travel_plan_trip_shares_update_own"
  on public.travel_plan_trip_shares
  for update
  using (auth.uid() = uploader_id)
  with check (auth.uid() = uploader_id);

-- Drop old signatures (RETURNS TABLE → jsonb is not CREATE OR REPLACE compatible).
drop function if exists public.publish_trip_share(text, text, jsonb, integer);
drop function if exists public.fetch_trip_share(text);

-- Publish / re-share: insert or refresh expired_dt (+72h).
create or replace function public.publish_trip_share(
  p_checksum text,
  p_trip_id text,
  p_payload jsonb,
  p_ttl_hours integer default 72
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_checksum text := lower(trim(p_checksum));
  v_uid uuid := auth.uid();
  v_ttl integer := greatest(coalesce(p_ttl_hours, 72), 1);
  v_expired timestamptz := now() + make_interval(hours => v_ttl);
  r public.travel_plan_trip_shares%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if v_checksum is null or length(v_checksum) <> 64 then
    raise exception 'invalid checksum';
  end if;

  insert into public.travel_plan_trip_shares as s (
    checksum,
    uploader_id,
    trip_id,
    payload,
    created_at,
    expired_dt
  ) values (
    v_checksum,
    v_uid,
    p_trip_id,
    p_payload,
    now(),
    v_expired
  )
  on conflict (checksum) do update
  set
    uploader_id = excluded.uploader_id,
    trip_id = excluded.trip_id,
    payload = excluded.payload,
    created_at = now(),
    expired_dt = excluded.expired_dt
  returning * into r;

  return jsonb_build_object(
    'checksum', r.checksum,
    'uploader_id', r.uploader_id,
    'trip_id', r.trip_id,
    'expired_dt', r.expired_dt
  );
end;
$$;

create or replace function public.fetch_trip_share(p_checksum text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.travel_plan_trip_shares%rowtype;
begin
  select *
  into r
  from public.travel_plan_trip_shares s
  where s.checksum = lower(trim(p_checksum))
    and s.expired_dt > now()
  limit 1;

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'checksum', r.checksum,
    'uploader_id', r.uploader_id,
    'trip_id', r.trip_id,
    'payload', r.payload,
    'created_at', r.created_at,
    'expired_dt', r.expired_dt
  );
end;
$$;

revoke all on function public.publish_trip_share(text, text, jsonb, integer) from public;
grant execute on function public.publish_trip_share(text, text, jsonb, integer) to authenticated;

revoke all on function public.fetch_trip_share(text) from public;
grant execute on function public.fetch_trip_share(text) to anon, authenticated;
