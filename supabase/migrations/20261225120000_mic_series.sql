-- Open mics that denverstandup.com does not list, added by hand or by the scout, and the venues
-- the scout checks on every run. Each mic's dates for the next 90 days are written into
-- public.listings (source 'mics'), so they show up in the Log picker next to the imported mics.

create table public.mic_series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null default 'manual' check (source in ('manual', 'scout')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  venue_name text not null check (char_length(btrim(venue_name)) between 1 and 200),
  address text check (char_length(address) <= 300),
  city text check (char_length(city) <= 100),
  state text check (char_length(state) <= 50),
  -- once: on_date. weekly: weekday. biweekly: on_date is one known date. monthly: weekday and
  -- week_of_month (1-5, or -1 for the last one).
  recurrence text not null check (recurrence in ('once', 'weekly', 'biweekly', 'monthly')),
  weekday smallint check (weekday between 0 and 6),
  week_of_month smallint check (week_of_month in (-1, 1, 2, 3, 4, 5)),
  on_date date,
  start_time time not null,
  signup text check (char_length(signup) <= 500),
  source_url text check (source_url ~ '^https?://' and char_length(source_url) <= 2000),
  notes text check (char_length(notes) <= 2000),
  active boolean not null default true,
  scout_run_id bigint references public.scout_runs (id) on delete set null,
  -- Same mic whatever the punctuation or case; the scout computes the same key (micFingerprint).
  fingerprint text generated always as (
    btrim(lower(regexp_replace(title, '[^a-zA-Z0-9]+', ' ', 'g'))) || '|' ||
    btrim(lower(regexp_replace(venue_name, '[^a-zA-Z0-9]+', ' ', 'g')))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, fingerprint),
  check (
    (recurrence = 'once' and on_date is not null)
    or (recurrence = 'weekly' and weekday is not null)
    or (recurrence = 'biweekly' and on_date is not null)
    or (recurrence = 'monthly' and weekday is not null and week_of_month is not null)
  )
);

create trigger mic_series_touch_updated_at before update on public.mic_series
for each row execute function public.touch_updated_at();

create table public.mic_watch_venues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null default 'manual' check (source in ('manual', 'scout')),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  url text check (url ~ '^https?://' and char_length(url) <= 2000),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create unique index mic_watch_venues_owner_name_idx on public.mic_watch_venues (owner_id, lower(btrim(name)));

alter table public.mic_series enable row level security;
alter table public.mic_watch_venues enable row level security;
create policy mic_series_owner_access on public.mic_series for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy mic_watch_venues_owner_access on public.mic_watch_venues for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.mic_series, public.mic_watch_venues from anon, authenticated;
grant select, insert, update, delete on public.mic_series, public.mic_watch_venues to authenticated;
grant all on public.mic_series, public.mic_watch_venues to service_role;

-- Writes each active mic's dates for the next 90 days (Denver time) into public.listings and removes
-- future dates that no longer apply; dates that still apply keep their listing id. Past dates stay, so a set logged the next morning still finds
-- its listing. Security definer because listings are read-only to signed-in users.
create function public.refresh_mic_listings(target_series uuid default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Denver')::date;
begin
  -- Dates from the last 36 hours are included, matching the Log picker's look-back, so a mic added
  -- after tonight's show started can still be logged. Only future dates are ever removed.
  -- One statement: work out the dates each mic should have, drop future dates that are not among
  -- them, and upsert the rest, so a date that still applies keeps its listing id.
  with wanted as (
    select mic.id::text || ':' || d::date::text as occurrence_id, mic.id::text as series_id, mic.title,
      (d::date + mic.start_time) at time zone 'America/Denver' as starts_at,
      mic.venue_name, mic.address, mic.city, mic.state, mic.source_url
    from public.mic_series mic
    cross join generate_series(today - 2, today + 90, interval '1 day') d
    where mic.active
      and (target_series is null or mic.id = target_series)
      and ((d::date + mic.start_time) at time zone 'America/Denver') > now() - interval '36 hours'
      and case mic.recurrence
        when 'once' then d::date = mic.on_date
        when 'weekly' then extract(dow from d) = mic.weekday
        when 'biweekly' then d::date >= mic.on_date and (d::date - mic.on_date) % 14 = 0
        when 'monthly' then extract(dow from d) = mic.weekday and (
          (mic.week_of_month = -1 and extract(month from d + interval '7 days') <> extract(month from d))
          or (mic.week_of_month > 0 and (extract(day from d)::int - 1) / 7 + 1 = mic.week_of_month))
        else false
      end
  ), removed as (
    delete from public.listings listing
    where listing.source = 'mics'
      and listing.starts_at > now()
      and (target_series is null or listing.source_series_id = target_series::text)
      and listing.source_occurrence_id not in (select occurrence_id from wanted)
      and not exists (select 1 from public.sets s where s.listing_id = listing.id)
  )
  insert into public.listings (source, source_occurrence_id, source_series_id, title, kind, starts_at,
    venue_name, address, city, state, source_url)
  select 'mics', occurrence_id, series_id, title, 'open_mic', starts_at, venue_name, address, city, state, source_url
  from wanted
  on conflict (source, source_occurrence_id) do update
    set title = excluded.title, starts_at = excluded.starts_at, venue_name = excluded.venue_name,
      address = excluded.address, city = excluded.city, state = excluded.state,
      source_url = excluded.source_url, last_seen_at = now();
end;
$$;

revoke execute on function public.refresh_mic_listings(uuid) from public, anon, authenticated;
grant execute on function public.refresh_mic_listings(uuid) to service_role;

create function public.mic_series_refresh_listings() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_mic_listings(coalesce(new.id, old.id));
  return null;
end;
$$;
revoke execute on function public.mic_series_refresh_listings() from public, anon, authenticated;

create trigger mic_series_refresh_listings after insert or update or delete on public.mic_series
for each row execute function public.mic_series_refresh_listings();

-- Roll the 90-day window forward once a day, after the denverstandup.com import.
select cron.schedule('refresh-mic-listings', '41 13 * * *', $$ select public.refresh_mic_listings(); $$);
