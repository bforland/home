-- Bit versions: the text of a top-level bit, either from a performance (cut from the set's transcript)
-- or written by hand as a draft. Each bit can star one version.

create table public.bit_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  bit_id uuid not null references public.bits (id) on delete cascade,
  -- Null for a draft that was never performed.
  set_id uuid references public.sets (id) on delete cascade,
  label text check (label is null or (char_length(label) between 1 and 120 and label = btrim(label))),
  body text not null check (char_length(body) between 1 and 50000),
  written_on date not null default current_date,
  -- Where the text sits in the set's transcript: [[start, end], ...] character offsets, in order.
  -- More than one span when the bit came back later in the set (a callback). Null for drafts and hand-edited text.
  spans jsonb check (spans is null or jsonb_typeof(spans) = 'array'),
  source text not null default 'manual' check (source in ('claude', 'manual')),
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One version of a bit per performance.
create unique index bit_versions_set_bit_idx on public.bit_versions (set_id, bit_id) where set_id is not null;
create index bit_versions_bit_idx on public.bit_versions (bit_id);

create trigger bit_versions_touch_updated_at before update on public.bit_versions
for each row execute function public.touch_updated_at();

-- Versions belong to top-level bits, and the bit and set share the version's owner.
create function public.check_bit_version() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.bits where id = new.bit_id and owner_id = new.owner_id and parent_id is null) then
    raise exception 'versions belong to top-level bits';
  end if;
  if new.set_id is not null and not exists (select 1 from public.sets where id = new.set_id and owner_id = new.owner_id) then
    raise exception 'set not found';
  end if;
  return new;
end;
$$;
create trigger bit_versions_check before insert or update of bit_id, set_id, owner_id on public.bit_versions
for each row execute function public.check_bit_version();

-- The starred version. A single column means a bit can only ever have one.
alter table public.bits add column starred_version_id uuid references public.bit_versions (id) on delete set null;

create function public.check_starred_version() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.starred_version_id is not null
    and not exists (select 1 from public.bit_versions where id = new.starred_version_id and bit_id = new.id) then
    raise exception 'the starred version must belong to this bit';
  end if;
  return new;
end;
$$;
create trigger bits_check_starred before insert or update of starred_version_id on public.bits
for each row execute function public.check_starred_version();

-- When the transcript and outline were last split, so an unchanged set is never sent to Claude twice.
alter table public.sets
  add column bits_split_hash text,
  add column bits_split_at timestamptz,
  add column bits_split_error text;

alter table public.bit_versions enable row level security;
create policy bit_versions_owner_access on public.bit_versions for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
revoke all on public.bit_versions from anon;
revoke all on public.bit_versions from authenticated;
grant select, insert, update, delete on public.bit_versions to authenticated;
grant all on public.bit_versions to service_role;

-- Usage now also counts drafts. New columns go last so the view can be replaced in place.
create or replace view public.bit_usage with (security_invoker = true) as
select b.id as bit_id,
       count(distinct sb.set_id)::int as times_run,
       min(s.performed_at) as first_run_at,
       max(s.performed_at) as last_run_at,
       (select count(*)::int from public.bit_versions v where v.bit_id = b.id and v.set_id is null) as draft_count
from public.bits b
left join public.set_bits sb on sb.bit_id = b.id
left join public.sets s on s.id = sb.set_id
group by b.id;

-- Fingerprint of what a split depends on: the transcript and the outline, in order.
create function public.set_split_hash(p_set_id uuid) returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select md5(coalesce(s.transcript, '') || '|' || coalesce(
    (select string_agg(sb.bit_id::text, ',' order by sb.position) from public.set_bits sb where sb.set_id = s.id), ''))
  from public.sets s where s.id = p_set_id;
$$;
revoke execute on function public.set_split_hash(uuid) from public, anon;
grant execute on function public.set_split_hash(uuid) to authenticated;

-- Save one split of a set's transcript in a single transaction.
-- p_versions: [{bit_id, body, spans, needs_review}]. Versions edited by hand are left alone, and
-- Claude's versions for bits no longer found in the set are removed. p_add_bits are bits found in the
-- transcript but missing from the outline; they are appended to it. Runs as the caller, so RLS applies.
create function public.apply_bit_split(p_set_id uuid, p_versions jsonb, p_add_bits uuid[]) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item jsonb;
  added uuid;
  next_position int;
  performed date;
begin
  select (performed_at at time zone 'America/Denver')::date into performed from public.sets where id = p_set_id;
  if performed is null then raise exception 'set not found'; end if;
  if jsonb_typeof(p_versions) is distinct from 'array' or jsonb_array_length(p_versions) > 100 then
    raise exception 'versions must be an array of at most 100 entries';
  end if;

  delete from public.bit_versions v
  where v.set_id = p_set_id and v.source = 'claude'
    and not exists (select 1 from jsonb_array_elements(p_versions) e where (e ->> 'bit_id')::uuid = v.bit_id);

  for item in select value from jsonb_array_elements(p_versions) loop
    insert into public.bit_versions (bit_id, set_id, body, spans, written_on, source, needs_review)
    values ((item ->> 'bit_id')::uuid, p_set_id, item ->> 'body', item -> 'spans', performed, 'claude',
            coalesce((item ->> 'needs_review')::boolean, false))
    on conflict (set_id, bit_id) where set_id is not null do update
      set body = excluded.body, spans = excluded.spans, written_on = excluded.written_on,
          needs_review = excluded.needs_review
      where public.bit_versions.source = 'claude';
  end loop;

  select coalesce(max(position) + 1, 0) into next_position from public.set_bits where set_id = p_set_id;
  foreach added in array coalesce(p_add_bits, '{}') loop
    if not exists (select 1 from public.set_bits where set_id = p_set_id and bit_id = added) then
      insert into public.set_bits (set_id, position, bit_id) values (p_set_id, next_position, added);
      next_position := next_position + 1;
    end if;
  end loop;

  update public.sets
  set bits_split_hash = public.set_split_hash(p_set_id), bits_split_at = now(), bits_split_error = null
  where id = p_set_id;
end;
$$;
revoke execute on function public.apply_bit_split(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.apply_bit_split(uuid, jsonb, uuid[]) to authenticated;
