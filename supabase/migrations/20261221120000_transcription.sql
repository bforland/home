-- Transcribing a set's audio with Gemini: the transcript plus the time of every word, so a bit's
-- stretch of the transcript maps to a stretch of the recording.

alter table public.sets
  -- [[startChar, endChar, startMs, endMs], ...] into sets.transcript; only valid for that exact text.
  add column transcript_words jsonb check (transcript_words is null or jsonb_typeof(transcript_words) = 'array'),
  -- The Gemini job in progress: {interaction, file}.
  add column transcribe_job jsonb,
  add column transcribe_status text check (transcribe_status in ('running', 'failed')),
  add column transcribe_error text,
  add column transcribed_at timestamptz;

-- Editing the transcript by hand makes the word timings wrong, so they're dropped.
create function public.drop_stale_word_timings() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.transcript is distinct from old.transcript and new.transcript_words is not distinct from old.transcript_words then
    new.transcript_words := null;
  end if;
  return new;
end;
$$;

create trigger sets_drop_stale_word_timings before update of transcript on public.sets
for each row execute function public.drop_stale_word_timings();

-- Save a finished transcription. Versions that pointed into the old transcript no longer line up,
-- so they're removed and the next split makes them again. Runs as the caller, so RLS applies.
create function public.save_transcription(p_set_id uuid, p_transcript text, p_words jsonb) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous text;
begin
  select transcript into previous from public.sets where id = p_set_id for update;
  if not found then raise exception 'set not found'; end if;
  if coalesce(length(p_transcript), 0) = 0 then raise exception 'transcript is empty'; end if;
  if jsonb_typeof(p_words) is distinct from 'array' then raise exception 'words must be an array'; end if;

  if previous is distinct from p_transcript then
    delete from public.bit_versions where set_id = p_set_id and spans is not null;
  end if;
  update public.sets set
    transcript = p_transcript,
    transcript_words = p_words,
    transcribe_job = null,
    transcribe_status = null,
    transcribe_error = null,
    transcribed_at = now(),
    bits_split_error = null
  where id = p_set_id;
end;
$$;

revoke all on function public.save_transcription(uuid, text, jsonb) from public, anon;
grant execute on function public.save_transcription(uuid, text, jsonb) to authenticated;
