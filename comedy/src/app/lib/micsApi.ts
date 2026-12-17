import type { MicSeriesRow, MicWatchVenueRow } from './database'
import type { validateMicDraft } from './mics'
import { requireSupabase } from './supabase'

type MicPayload = ReturnType<typeof validateMicDraft>['payload']

export async function fetchMics() {
  const { data, error } = await requireSupabase().from('mic_series').select('*').order('created_at')
  if (error) throw error
  return data as MicSeriesRow[]
}

// The next listing date of each mic, from the dates the database wrote into listings.
export async function fetchNextMicDates(now: Date) {
  const { data, error } = await requireSupabase().from('listings').select('source_series_id, starts_at')
    .eq('source', 'mics').gte('starts_at', now.toISOString()).order('starts_at').limit(1000)
  if (error) throw error
  const next = new Map<string, string>()
  for (const row of data as { source_series_id: string; starts_at: string }[]) if (!next.has(row.source_series_id)) next.set(row.source_series_id, row.starts_at)
  return next
}

export async function saveMic(payload: MicPayload, micId?: string) {
  const query = micId ? requireSupabase().from('mic_series').update(payload).eq('id', micId) : requireSupabase().from('mic_series').insert({ ...payload, source: 'manual' })
  const { error } = await query
  if (error) throw error.code === '23505' ? new Error('You already have a mic with that name at that venue.') : error
}

export async function setMicActive(micId: string, active: boolean) {
  const { error } = await requireSupabase().from('mic_series').update({ active }).eq('id', micId)
  if (error) throw error
}

export async function deleteMic(micId: string) {
  const { error } = await requireSupabase().from('mic_series').delete().eq('id', micId)
  if (error) throw error
}

export async function fetchWatchVenues() {
  const { data, error } = await requireSupabase().from('mic_watch_venues').select('*').order('created_at')
  if (error) throw error
  return data as MicWatchVenueRow[]
}

export async function addWatchVenue(venue: { name: string; url: string | null; notes: string | null }) {
  const { error } = await requireSupabase().from('mic_watch_venues').insert({ ...venue, source: 'manual' })
  if (error) throw error.code === '23505' ? new Error('That venue is already on the list.') : error
}

export async function deleteWatchVenue(venueId: string) {
  const { error } = await requireSupabase().from('mic_watch_venues').delete().eq('id', venueId)
  if (error) throw error
}
