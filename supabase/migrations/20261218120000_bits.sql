-- Bits: a global list of bits (with one level of sub-bits) and the ordered outline of bits run in each set.

create table public.bits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  parent_id uuid references public.bits (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200 and title = btrim(title)),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
-- One bit per title among siblings, ignoring case: "Airport" once at the top level, "TSA guy" once under it.
create unique index bits_owner_parent_title_idx
  on public.bits (owner_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(title));
create index bits_parent_idx on public.bits (parent_id);

create trigger bits_touch_updated_at before update on public.bits
for each row execute function public.touch_updated_at();

-- Sub-bits are one level deep, and a sub-bit belongs to the same owner as its parent.
create function public.check_bit_parent() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  parent public.bits%rowtype;
begin
  if new.parent_id is null then return new; end if;
  select * into parent from public.bits where id = new.parent_id;
  if parent.id is null or parent.owner_id <> new.owner_id then raise exception 'parent bit not found'; end if;
  if parent.parent_id is not null then raise exception 'sub-bits cannot have sub-bits'; end if;
  if exists (select 1 from public.bits where parent_id = new.id) then raise exception 'a bit with sub-bits cannot become a sub-bit'; end if;
  return new;
end;
$$;
create trigger bits_check_parent before insert or update of parent_id, owner_id on public.bits
for each row execute function public.check_bit_parent();

create table public.set_bits (
  set_id uuid not null references public.sets (id) on delete cascade,
  position int not null check (position >= 0),
  bit_id uuid not null references public.bits (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  primary key (set_id, position)
);
create index set_bits_bit_idx on public.set_bits (bit_id);

create function public.check_set_bit_owner() returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.sets where id = new.set_id and owner_id = new.owner_id)
    or not exists (select 1 from public.bits where id = new.bit_id and owner_id = new.owner_id) then
    raise exception 'set or bit not found';
  end if;
  return new;
end;
$$;
create trigger set_bits_check_owner before insert or update on public.set_bits
for each row execute function public.check_set_bit_owner();

alter table public.bits enable row level security;
alter table public.set_bits enable row level security;
create policy bits_owner_access on public.bits for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy set_bits_owner_access on public.set_bits for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.bits, public.set_bits from anon;
revoke all on public.bits, public.set_bits from authenticated;
grant select, insert, update, delete on public.bits, public.set_bits to authenticated;
grant all on public.bits, public.set_bits to service_role;

-- How often each bit has been run, for the bits list now and usage-over-time analysis later.
create view public.bit_usage with (security_invoker = true) as
select b.id as bit_id,
       count(distinct sb.set_id)::int as times_run,
       min(s.performed_at) as first_run_at,
       max(s.performed_at) as last_run_at
from public.bits b
left join public.set_bits sb on sb.bit_id = b.id
left join public.sets s on s.id = sb.set_id
group by b.id;
revoke all on public.bit_usage from anon;
grant select on public.bit_usage to authenticated;

-- Replace a set's bit outline in one transaction. Items are [{title, level}] in order; level 1 is a
-- sub-bit of the nearest level-0 item above it. Titles are matched to existing bits (ignoring case)
-- or created. Runs as the caller, so RLS scopes every read and write to their own rows.
create function public.save_set_bits(p_set_id uuid, p_items jsonb) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item jsonb;
  item_title text;
  parent_bit uuid := null;
  current_bit uuid;
  next_position int := 0;
begin
  if not exists (select 1 from public.sets where id = p_set_id) then raise exception 'set not found'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then
    raise exception 'items must be an array of at most 100 entries';
  end if;
  delete from public.set_bits where set_id = p_set_id;
  for item in select value from jsonb_array_elements(p_items) loop
    item_title := btrim(regexp_replace(coalesce(item ->> 'title', ''), '\s+', ' ', 'g'));
    continue when item_title = '';
    if char_length(item_title) > 200 then raise exception 'bit titles must be at most 200 characters'; end if;
    if (item ->> 'level') = '1' and parent_bit is not null then
      select id into current_bit from public.bits where parent_id = parent_bit and lower(title) = lower(item_title) limit 1;
      if current_bit is null then
        insert into public.bits (title, parent_id) values (item_title, parent_bit) returning id into current_bit;
      end if;
    else
      select id into current_bit from public.bits where parent_id is null and lower(title) = lower(item_title) limit 1;
      if current_bit is null then
        insert into public.bits (title) values (item_title) returning id into current_bit;
      end if;
      parent_bit := current_bit;
    end if;
    insert into public.set_bits (set_id, position, bit_id) values (p_set_id, next_position, current_bit);
    next_position := next_position + 1;
  end loop;
end;
$$;
revoke execute on function public.save_set_bits(uuid, jsonb) from public, anon;
grant execute on function public.save_set_bits(uuid, jsonb) to authenticated;
