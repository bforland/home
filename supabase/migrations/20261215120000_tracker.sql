create type public.set_kind as enum ('open_mic', 'show', 'showcase', 'other');

create table public.listings (
  id bigint generated always as identity primary key,
  source text not null default 'denverstandup',
  source_occurrence_id text not null,
  source_series_id text,
  source_series_slug text,
  source_venue_id text,
  title text not null,
  kind public.set_kind not null,
  starts_at timestamptz not null,
  venue_name text,
  address text,
  city text,
  state text,
  postal_code text,
  organization text,
  source_url text,
  latitude double precision,
  longitude double precision,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (source, source_occurrence_id)
);
create index listings_starts_at_idx on public.listings (starts_at);

create table public.listing_imports (
  id bigint generated always as identity primary key,
  source text not null default 'denverstandup',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  tags_seen int,
  listings_parsed int,
  listings_upserted int,
  skipped_count int,
  error text
);
create index listing_imports_started_at_idx on public.listing_imports (started_at desc);

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  address text,
  city text,
  latitude double precision,
  longitude double precision,
  source text,
  source_venue_id text,
  notes text,
  created_at timestamptz not null default now(),
  unique (owner_id, source, source_venue_id)
);

create table public.sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  venue_id uuid references public.venues (id) on delete set null,
  listing_id bigint references public.listings (id) on delete set null,
  kind public.set_kind not null default 'open_mic',
  performed_at timestamptz not null default now(),
  slot_minutes numeric(5,1) check (slot_minutes > 0),
  stage_minutes numeric(5,1) check (stage_minutes >= 0),
  rating smallint check (rating between 1 and 5),
  crowd_size int check (crowd_size >= 0),
  notes text,
  recorder_share_url text check (recorder_share_url is null or recorder_share_url ~ '^https://recorder\.google\.com/'),
  audio_path text,
  transcript text,
  is_public boolean not null default false,
  ticket_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sets_owner_performed_at_idx on public.sets (owner_id, performed_at desc);

create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger sets_touch_updated_at before update on public.sets
for each row execute function public.touch_updated_at();

alter table public.listings enable row level security;
alter table public.listing_imports enable row level security;
alter table public.venues enable row level security;
alter table public.sets enable row level security;

create policy venues_owner_access on public.venues for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy sets_owner_access on public.sets for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy listings_authenticated_read on public.listings for select to authenticated using (true);
create policy listing_imports_authenticated_read on public.listing_imports for select to authenticated using (true);

revoke all on public.listings, public.listing_imports, public.venues, public.sets from anon;
-- Remove any auto-exposed write grants before granting only the intended operations.
revoke all on public.listings, public.listing_imports, public.venues, public.sets from authenticated;
grant select, insert, update, delete on public.venues, public.sets to authenticated;
grant select on public.listings, public.listing_imports to authenticated;
-- Service-role imports must also work when auto-exposure defaults are disabled.
grant all on public.listings, public.listing_imports, public.venues, public.sets to service_role;
grant usage, select on sequence public.listings_id_seq, public.listing_imports_id_seq to service_role;

create function public.ensure_venue_for_listing(target_listing_id bigint) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_listing public.listings%rowtype;
  target_venue_id uuid;
  target_venue_name text;
begin
  select * into target_listing from public.listings where id = target_listing_id;
  if not found then
    raise exception 'Listing % not found', target_listing_id;
  end if;
  target_venue_name := coalesce(target_listing.venue_name, target_listing.title);

  if target_listing.source_venue_id is not null then
    insert into public.venues (name, address, city, latitude, longitude, source, source_venue_id)
    values (target_venue_name, target_listing.address, target_listing.city, target_listing.latitude,
      target_listing.longitude, target_listing.source, target_listing.source_venue_id)
    on conflict (owner_id, source, source_venue_id) do update
      set name = excluded.name, address = excluded.address, city = excluded.city,
        latitude = excluded.latitude, longitude = excluded.longitude
    returning id into target_venue_id;
  else
    select id into target_venue_id from public.venues
    where owner_id = (select auth.uid()) and lower(name) = lower(target_venue_name)
    order by created_at, id limit 1;
    if target_venue_id is null then
      insert into public.venues (name, address, city, latitude, longitude, source, source_venue_id)
      values (target_venue_name, target_listing.address, target_listing.city, target_listing.latitude,
        target_listing.longitude, null, null)
      returning id into target_venue_id;
    end if;
  end if;
  return target_venue_id;
end;
$$;

revoke execute on function public.ensure_venue_for_listing(bigint) from public, anon;
grant execute on function public.ensure_venue_for_listing(bigint) to authenticated;
