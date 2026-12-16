-- How long each telling of a bit ran, from the set's word timings: for each stretch of the
-- transcript, the first word's start to the last word's end, summed over the version's stretches.
-- Computed here so the Bits tab doesn't download every transcript. Runs as the caller (RLS).
create function public.bit_version_times()
returns table (version_id uuid, bit_id uuid, performed_at timestamptz, duration_ms integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.id, v.bit_id, s.performed_at, sum(t.span_ms)::integer
  from public.bit_versions v
  join public.sets s on s.id = v.set_id
  cross join lateral jsonb_array_elements(v.spans) span
  cross join lateral (
    select max((w ->> 3)::integer) - min((w ->> 2)::integer) as span_ms
    from jsonb_array_elements(s.transcript_words) w
    where (w ->> 1)::integer > (span ->> 0)::integer and (w ->> 0)::integer < (span ->> 1)::integer
  ) t
  where v.spans is not null and s.transcript_words is not null and t.span_ms is not null
  group by v.id, v.bit_id, s.performed_at
$$;

revoke all on function public.bit_version_times() from public, anon;
grant execute on function public.bit_version_times() to authenticated;
