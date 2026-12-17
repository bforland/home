-- Yearly goals: a simple checklist per year, shown collapsed at the top of the Profile page.

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  year int not null check (year between 2000 and 2100),
  text text not null check (char_length(btrim(text)) between 1 and 300),
  position int not null default 0,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index goals_owner_year_idx on public.goals (owner_id, year, position);

create trigger goals_touch_updated_at before update on public.goals
for each row execute function public.touch_updated_at();

alter table public.goals enable row level security;
create policy goals_owner_access on public.goals for all to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

revoke all on public.goals from anon;
revoke all on public.goals from authenticated;
grant select, insert, update, delete on public.goals to authenticated;
grant all on public.goals to service_role;
