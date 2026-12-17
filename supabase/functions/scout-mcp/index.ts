import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { handleScoutRequest, type KnownMic, type KnownOpportunity, type ListedOpenMicRow, type ScoutStore, type WatchVenue } from '../_shared/scoutMcp.ts'

// Service-role client acting as the single owner. Every read and write sets owner_id explicitly.
function createStore(ownerId: string): ScoutStore {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase service configuration is missing')
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
  const check = <T>({ data, error }: { data: T; error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
    return data
  }
  return {
    async getProfile() {
      return check(await db.from('comedian_profile').select('*').eq('owner_id', ownerId).maybeSingle())
    },
    async getTapes() {
      return check(await db.from('tapes').select('id,title,url,minutes,is_clean,is_unedited,recorded_on,notes').eq('owner_id', ownerId).order('created_at'))
    },
    async listOpportunities() {
      return check(await db.from('opportunities').select('id,fingerprint,title,status,deadline').eq('owner_id', ownerId)) as KnownOpportunity[]
    },
    async listUpcomingSets(fromIso, toIso) {
      const rows = check(await db.from('sets').select('performed_at, venue:venues(name)').eq('owner_id', ownerId)
        .gte('performed_at', fromIso).lte('performed_at', toIso).order('performed_at')) as unknown as { performed_at: string; venue: { name: string } | null }[]
      return rows.map(row => ({
        date: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date(row.performed_at)),
        venue: row.venue?.name ?? null,
      }))
    },
    // Shared listings, not owner rows: the denverstandup.com import, open mics only. The tracker's
    // own mics (source 'mics') reach the scout as known_mics instead.
    async listListedOpenMics(fromIso, toIso) {
      return check(await db.from('listings').select('title, venue_name, city, starts_at').eq('kind', 'open_mic').neq('source', 'mics')
        .gte('starts_at', fromIso).lte('starts_at', toIso).order('starts_at').limit(1000)) as ListedOpenMicRow[]
    },
    async listMics() {
      return check(await db.from('mic_series').select('id, fingerprint, title, venue_name, source, active, recurrence, weekday, week_of_month, on_date, start_time')
        .eq('owner_id', ownerId).order('created_at')) as KnownMic[]
    },
    async insertMic(record) {
      const row = check(await db.from('mic_series').insert({ ...record, owner_id: ownerId }).select('id').single())
      return (row as { id: string }).id
    },
    async updateMic(id, record) {
      check(await db.from('mic_series').update(record).eq('id', id).eq('owner_id', ownerId))
    },
    async listWatchVenues() {
      return check(await db.from('mic_watch_venues').select('name, url, notes').eq('owner_id', ownerId).order('created_at')) as WatchVenue[]
    },
    async insertWatchVenue(record) {
      check(await db.from('mic_watch_venues').insert({ ...record, owner_id: ownerId }))
    },
    async getLastRunStartedAt() {
      const row = check(await db.from('scout_runs').select('started_at').eq('owner_id', ownerId)
        .not('finished_at', 'is', null).order('started_at', { ascending: false }).limit(1).maybeSingle())
      return (row as { started_at: string } | null)?.started_at ?? null
    },
    async createRun() {
      const row = check(await db.from('scout_runs').insert({ owner_id: ownerId }).select('id').single())
      return (row as { id: number }).id
    },
    async getRun(runId) {
      return check(await db.from('scout_runs').select('id,saved_count,updated_count,skipped_count').eq('owner_id', ownerId).eq('id', runId).maybeSingle())
    },
    async insertOpportunity(record) {
      const row = check(await db.from('opportunities').insert({ ...record, owner_id: ownerId }).select('id').single())
      return (row as { id: string }).id
    },
    async updateOpportunity(id, record) {
      check(await db.from('opportunities').update(record).eq('owner_id', ownerId).eq('id', id).in('status', ['new', 'interested']))
    },
    async expireOverdue(today) {
      check(await db.from('opportunities').update({ status: 'expired' }).eq('owner_id', ownerId).eq('status', 'new').lt('deadline', today))
    },
    async updateRun(runId, fields) {
      check(await db.from('scout_runs').update(fields).eq('owner_id', ownerId).eq('id', runId))
    },
  }
}

Deno.serve(async request => {
  const ownerId = Deno.env.get('OWNER_USER_ID')
  if (!ownerId) return new Response(null, { status: 401 })
  try {
    return await handleScoutRequest(request, { store: createStore(ownerId), expectedToken: Deno.env.get('SCOUT_MCP_TOKEN') })
  } catch (error) {
    console.error('scout-mcp failed', error)
    return new Response(null, { status: 500 })
  }
})
