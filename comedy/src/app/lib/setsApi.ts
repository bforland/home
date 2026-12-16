import type { ListingImportRow, ListingRow, SetRow, VenueRow } from './database'
import type { HeatmapSet } from './heatmap'
import { requireSupabase } from './supabase'
import { draftToSetPayload } from './setForm'
import { recordingContentType, recordingExtension } from './recordingFile'

type SetPayload = ReturnType<typeof draftToSetPayload> & { audio_path?: string | null }
const setSelection = '*, venue:venues(*), listing:listings(title,source_url)'

export async function fetchSetsPage({ beforePerformedAt, pageSize = 20 }: { beforePerformedAt?: string; pageSize?: number } = {}) {
  let query = requireSupabase().from('sets').select(setSelection).order('performed_at', { ascending: false }).limit(pageSize)
  if (beforePerformedAt) query = query.lt('performed_at', beforePerformedAt)
  const { data, error } = await query
  if (error) throw error
  return data as SetRow[]
}

export async function fetchSet(setId: string) {
  const { data, error } = await requireSupabase().from('sets').select(setSelection).eq('id', setId).single()
  if (error) throw error
  return data as SetRow
}

export async function createSet(payload: SetPayload) {
  const { data, error } = await requireSupabase().from('sets').insert(payload).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function updateSet(setId: string, payload: Partial<SetPayload>) {
  const { error } = await requireSupabase().from('sets').update(payload).eq('id', setId)
  if (error) throw error
}

// Sets near now that a share from Recorder could belong to. Transcripts can be long, so only
// whether a set has one is fetched.
export async function fetchRecentSets(now: Date, days: number) {
  const client = requireSupabase()
  const from = new Date(now.getTime() - days * 86400000).toISOString()
  const to = new Date(now.getTime() + 86400000).toISOString()
  const [sets, transcribed] = await Promise.all([
    client.from('sets').select('id, performed_at, kind, recorder_share_url, audio_path, venue:venues(name), listing:listings(title)')
      .gte('performed_at', from).lte('performed_at', to).order('performed_at', { ascending: false }).limit(200),
    client.from('sets').select('id').gte('performed_at', from).lte('performed_at', to)
      .not('transcript', 'is', null).neq('transcript', '').limit(200),
  ])
  if (sets.error) throw sets.error
  if (transcribed.error) throw transcribed.error
  const withTranscript = new Set((transcribed.data as { id: string }[]).map(row => row.id))
  return (sets.data as unknown as Omit<RecentSet, 'transcript'>[])
    .map(set => ({ ...set, transcript: withTranscript.has(set.id) ? '(transcript)' : null }))
}

export type RecentSet = Pick<SetRow, 'id' | 'performed_at' | 'kind' | 'recorder_share_url' | 'audio_path' | 'transcript'> & {
  venue: { name: string } | null
  listing: { title: string } | null
}

export async function deleteSet(setId: string) {
  const setRow = await fetchSet(setId)
  if (setRow.audio_path) {
    const { error } = await requireSupabase().storage.from('recordings').remove([setRow.audio_path])
    if (error) throw error
  }
  const { error } = await requireSupabase().from('sets').delete().eq('id', setId)
  if (error) throw error
}

export async function uploadRecording(setId: string, file: File, previousPath?: string | null) {
  if (file.size > 52428800) throw new Error('Audio must be 50 MB or smaller')
  const extension = recordingExtension(file.name)
  const contentType = recordingContentType(file.name, file.type)
  if (!extension || !contentType) throw new Error('Unsupported audio type. In Google Recorder, export the audio as .m4a.')
  const client = requireSupabase()
  const { data, error: authError } = await client.auth.getUser()
  if (authError) throw authError
  if (!data.user) throw new Error('Please sign in again')
  const recordingPath = `${data.user.id}/${setId}.${extension}`
  const { error } = await client.storage.from('recordings').upload(recordingPath, file, { upsert: true, contentType })
  if (error) throw error
  if (previousPath && previousPath !== recordingPath) {
    try {
      const { error: removalError } = await client.storage.from('recordings').remove([previousPath])
      if (removalError) console.warn('Could not remove previous recording', removalError)
    } catch (removalError) {
      console.warn('Could not remove previous recording', removalError)
    }
  }
  return recordingPath
}

export async function getRecordingUrl(path: string) {
  const { data, error } = await requireSupabase().storage.from('recordings').createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function fetchListingsAroundNow(now: Date) {
  const { data, error } = await requireSupabase().from('listings').select('*')
    .gte('starts_at', new Date(now.getTime() - 36 * 3600000).toISOString())
    .lte('starts_at', new Date(now.getTime() + 6 * 3600000).toISOString())
    .order('starts_at')
  if (error) throw error
  return data as ListingRow[]
}

export async function searchListingsRemote(query: string, now: Date) {
  const searchPattern = `%${query.trim().replace(/[\\%_(),"']/g, ' ')}%`
  const { data, error } = await requireSupabase().from('listings').select('*')
    .or(`title.ilike.${searchPattern},venue_name.ilike.${searchPattern}`)
    .gte('starts_at', new Date(now.getTime() - 30 * 86400000).toISOString())
    .lte('starts_at', new Date(now.getTime() + 7 * 86400000).toISOString())
    .order('starts_at', { ascending: false }).limit(50)
  if (error) throw error
  return data as ListingRow[]
}

export async function ensureVenueForListing(listingId: number) {
  const { data, error } = await requireSupabase().rpc('ensure_venue_for_listing', { target_listing_id: listingId })
  if (error) throw error
  return data as string
}

export async function fetchVenues() {
  const { data, error } = await requireSupabase().from('venues').select('*').order('name')
  if (error) throw error
  return data as VenueRow[]
}

export async function findOrCreateVenueByName(name: string) {
  const venueName = name.trim()
  const existingVenue = (await fetchVenues()).find(venue => venue.name.toLocaleLowerCase() === venueName.toLocaleLowerCase())
  if (existingVenue) return existingVenue.id
  const { data, error } = await requireSupabase().from('venues').insert({ name: venueName }).select('id').single()
  if (error) throw error
  return data.id as string
}

export async function fetchLatestListingImport() {
  const { data, error } = await requireSupabase().from('listing_imports').select('*').order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data as ListingImportRow | null
}

export async function triggerListingImport() {
  const { data, error } = await requireSupabase().functions.invoke('import-denverstandup')
  if (error) throw error
  if (data?.status === 'failed') throw new Error(data.error)
  return data
}

export async function fetchSetsForHeatmap(fromDate: string) {
  // Start a day early so time-zone differences never clip the first grid day; buildHeatmap trims exactly.
  const from = new Date(`${fromDate}T00:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 1)
  const { data, error } = await requireSupabase().from('sets').select('performed_at, kind, venue:venues(name)')
    .gte('performed_at', from.toISOString()).order('performed_at', { ascending: true }).limit(1000)
  if (error) throw error
  return data as unknown as HeatmapSet[]
}
