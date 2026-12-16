-- Corrections to a split: reassigning, nudging, splitting and merging the stretches of a set's
-- transcript, and moving a version to a different bit.

-- Save the corrected stretches of a set's transcript in one transaction.
-- p_versions: [{bit_id, body, spans, needs_review}], one per bit, all marked as edited by hand.
-- Versions of this set that point at the transcript but are no longer listed are removed; versions
-- typed by hand (no spans) are kept. p_add_bits join the set's outline; p_remove_bits (and their
-- sub-bits) leave it. Runs as the caller, so RLS applies.
create function public.save_set_segments(p_set_id uuid, p_versions jsonb, p_add_bits uuid[], p_remove_bits uuid[]) returns void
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
  where v.set_id = p_set_id and v.spans is not null
    and not exists (select 1 from jsonb_array_elements(p_versions) e where (e ->> 'bit_id')::uuid = v.bit_id);

  for item in select value from jsonb_array_elements(p_versions) loop
    insert into public.bit_versions (bit_id, set_id, body, spans, written_on, source, needs_review)
    values ((item ->> 'bit_id')::uuid, p_set_id, item ->> 'body', item -> 'spans', performed, 'manual',
            coalesce((item ->> 'needs_review')::boolean, false))
    on conflict (set_id, bit_id) where set_id is not null do update
      set body = excluded.body, spans = excluded.spans, source = 'manual', needs_review = excluded.needs_review;
  end loop;

  delete from public.set_bits sb
  using public.bits b
  where sb.set_id = p_set_id and b.id = sb.bit_id
    and (b.id = any (coalesce(p_remove_bits, '{}')) or b.parent_id = any (coalesce(p_remove_bits, '{}')));

  select coalesce(max(position) + 1, 0) into next_position from public.set_bits where set_id = p_set_id;
  foreach added in array coalesce(p_add_bits, '{}') loop
    if not exists (select 1 from public.set_bits where set_id = p_set_id and bit_id = added) then
      insert into public.set_bits (set_id, position, bit_id) values (p_set_id, next_position, added);
      next_position := next_position + 1;
    end if;
  end loop;

  -- The outline changed by hand, not by an edit to it, so don't let that trigger a fresh split.
  update public.sets set bits_split_hash = public.set_split_hash(p_set_id), bits_split_error = null where id = p_set_id;
end;
$$;
revoke execute on function public.save_set_segments(uuid, jsonb, uuid[], uuid[]) from public, anon;
grant execute on function public.save_set_segments(uuid, jsonb, uuid[], uuid[]) to authenticated;

-- Move a version to another top-level bit. If that bit already has a version from the same set,
-- the two are merged in transcript order. The set's outline follows: the new bit joins it, and the
-- old bit leaves it when it has no version from that set any more. A star on the old bit is cleared.
create function public.move_bit_version(p_version_id uuid, p_bit_id uuid) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  moving public.bit_versions%rowtype;
  existing public.bit_versions%rowtype;
  merged_spans jsonb;
  result_id uuid;
  next_position int;
begin
  select * into moving from public.bit_versions where id = p_version_id;
  if moving.id is null then raise exception 'version not found'; end if;
  if not exists (select 1 from public.bits where id = p_bit_id and parent_id is null) then raise exception 'bit not found'; end if;
  if moving.bit_id = p_bit_id then return moving.id; end if;

  update public.bits set starred_version_id = null where id = moving.bit_id and starred_version_id = moving.id;

  if moving.set_id is not null then
    select * into existing from public.bit_versions where set_id = moving.set_id and bit_id = p_bit_id;
  end if;

  if existing.id is null then
    update public.bit_versions set bit_id = p_bit_id, source = 'manual', needs_review = false where id = moving.id;
    result_id := moving.id;
  else
    if existing.spans is not null and moving.spans is not null then
      select jsonb_agg(span order by (span ->> 0)::int) into merged_spans
      from (select jsonb_array_elements(existing.spans) as span union all select jsonb_array_elements(moving.spans)) spans;
    end if;
    update public.bit_versions
    set body = case when coalesce((existing.spans -> 0 ->> 0)::int, 0) <= coalesce((moving.spans -> 0 ->> 0)::int, 0)
                    then existing.body || E'\n\n…\n\n' || moving.body
                    else moving.body || E'\n\n…\n\n' || existing.body end,
        spans = merged_spans, source = 'manual', needs_review = false
    where id = existing.id;
    delete from public.bit_versions where id = moving.id;
    result_id := existing.id;
  end if;

  if moving.set_id is not null then
    if not exists (select 1 from public.set_bits where set_id = moving.set_id and bit_id = p_bit_id) then
      select coalesce(max(position) + 1, 0) into next_position from public.set_bits where set_id = moving.set_id;
      insert into public.set_bits (set_id, position, bit_id) values (moving.set_id, next_position, p_bit_id);
    end if;
    delete from public.set_bits sb using public.bits b
    where sb.set_id = moving.set_id and b.id = sb.bit_id and (b.id = moving.bit_id or b.parent_id = moving.bit_id);
    update public.sets set bits_split_hash = public.set_split_hash(moving.set_id) where id = moving.set_id;
  end if;
  return result_id;
end;
$$;
revoke execute on function public.move_bit_version(uuid, uuid) from public, anon;
grant execute on function public.move_bit_version(uuid, uuid) to authenticated;
