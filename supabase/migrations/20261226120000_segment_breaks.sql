-- Where the set's transcript is split between two stretches that aren't labelled yet. Labelled
-- stretches keep their edges in bit_versions.spans; these offsets keep the rest, so splitting a
-- set into unlabelled stretches survives a reload and labelling one at a time.

alter table public.sets
  add column segment_breaks integer[] not null default '{}' check (cardinality(segment_breaks) <= 1000);

-- The offsets point into the transcript, so a different transcript drops them.
create function public.drop_stale_segment_breaks() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.transcript is distinct from old.transcript and new.segment_breaks is not distinct from old.segment_breaks then
    new.segment_breaks := '{}';
  end if;
  return new;
end;
$$;

create trigger sets_drop_stale_segment_breaks before update of transcript on public.sets
for each row execute function public.drop_stale_segment_breaks();
