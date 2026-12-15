-- Phase 4a: opportunity scout. The agent writes only through the scout-mcp Edge Function (service role).

create type public.material_rating as enum ('clean', 'mostly_clean', 'dirty');
create type public.opportunity_type as enum ('festival', 'contest', 'showcase', 'booking', 'college', 'branded_open_call', 'other');
create type public.draft_kind as enum ('pitch_email', 'application_cheat_sheet');
create type public.opportunity_status as enum ('new', 'interested', 'dismissed', 'applied', 'accepted', 'rejected', 'expired');
create type public.submission_result as enum ('pending', 'accepted', 'rejected', 'no_response');

create table public.comedian_profile (
  owner_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  home_city text not null default 'Denver, CO',
  travel_radius_miles int check (travel_radius_miles >= 0),
  willing_to_fly boolean not null default false,
  blackout_dates daterange[] not null default '{}',
  material_rating public.material_rating not null default 'clean',
  ready_set_minutes int[] not null default '{}',
  credits text,
  bio_50 text,
  bio_150 text,
  bio_300 text,
  years_performing int check (years_performing >= 0),
  notes_for_scout text,
  updated_at timestamptz not null default now()
);

create table public.tapes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  url text not null check (url ~ '^https://'),
  minutes numeric(5,1) check (minutes > 0),
  is_clean boolean not null default true,
  is_unedited boolean not null default false,
  recorded_on date,
  notes text,
  created_at timestamptz not null default now()
);
create index tapes_owner_idx on public.tapes (owner_id);

create table public.scout_runs (
  id bigint generated always as identity primary key,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  session_id text,
  saved_count int not null default 0,
  updated_count int not null default 0,
  skipped_count int not null default 0,
  summary text
);
create index scout_runs_owner_started_idx on public.scout_runs (owner_id, started_at desc);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fingerprint text not null,
  title text not null,
  organizer text,
  type public.opportunity_type not null default 'other',
  location text,
  event_start date,
  event_end date,
  deadline date,
  deadlines jsonb not null default '[]',
  fee_usd numeric(8,2) check (fee_usd >= 0),
  tape_requirements jsonb,
  eligibility text,
  submission_url text check (submission_url is null or submission_url ~ '^https://'),
  source_urls text[] not null default '{}',
  fit_score int check (fit_score between 0 and 100),
  fit_reasons text[] not null default '{}',
  recommended_tape_id uuid references public.tapes (id) on delete set null,
  missing_assets text[] not null default '{}',
  calendar_conflict boolean not null default false,
  draft_kind public.draft_kind,
  draft text check (draft is null or char_length(draft) <= 6000),
  status public.opportunity_status not null default 'new',
  dismiss_reason text,
  first_seen_run_id bigint references public.scout_runs (id) on delete set null,
  last_seen_run_id bigint references public.scout_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, fingerprint)
);
create index opportunities_owner_status_deadline_idx on public.opportunities (owner_id, status, deadline);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  submitted_on date not null default current_date,
  tape_id uuid references public.tapes (id) on delete set null,
  fee_paid_usd numeric(8,2) check (fee_paid_usd >= 0),
  result public.submission_result not null default 'pending',
  result_notes text,
  created_at timestamptz not null default now()
);
create index submissions_opportunity_idx on public.submissions (opportunity_id);

create trigger comedian_profile_touch_updated_at before update on public.comedian_profile
for each row execute function public.touch_updated_at();
create trigger opportunities_touch_updated_at before update on public.opportunities
for each row execute function public.touch_updated_at();

alter table public.comedian_profile enable row level security;
alter table public.tapes enable row level security;
alter table public.scout_runs enable row level security;
alter table public.opportunities enable row level security;
alter table public.submissions enable row level security;

create policy comedian_profile_owner_access on public.comedian_profile for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy tapes_owner_access on public.tapes for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy scout_runs_owner_access on public.scout_runs for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy opportunities_owner_access on public.opportunities for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy submissions_owner_access on public.submissions for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.comedian_profile, public.tapes, public.scout_runs, public.opportunities, public.submissions from anon;
revoke all on public.comedian_profile, public.tapes, public.scout_runs, public.opportunities, public.submissions from authenticated;
grant select, insert, update, delete on public.comedian_profile, public.tapes, public.opportunities, public.submissions to authenticated;
-- Scout runs are written only by the Edge Function; the app just reads them.
grant select on public.scout_runs to authenticated;
grant all on public.comedian_profile, public.tapes, public.scout_runs, public.opportunities, public.submissions to service_role;
grant usage, select on sequence public.scout_runs_id_seq to service_role;
