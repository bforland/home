import type {
  ComedianProfileRow, OpportunityRow, OpportunityStatus, ScoutRunRow, SubmissionResult, SubmissionRow, TapeRow,
} from './database'
import { requireSupabase } from './supabase'

export async function fetchProfile() {
  const { data, error } = await requireSupabase().from('comedian_profile').select('*').maybeSingle()
  if (error) throw error
  return data as ComedianProfileRow | null
}

export async function saveProfile(payload: Omit<ComedianProfileRow, 'owner_id' | 'updated_at'>) {
  // owner_id defaults to auth.uid(), and it is the primary key, so upsert targets the caller's row.
  const { error } = await requireSupabase().from('comedian_profile').upsert(payload, { onConflict: 'owner_id' })
  if (error) throw error
}

export async function fetchTapes() {
  const { data, error } = await requireSupabase().from('tapes').select('*').order('created_at')
  if (error) throw error
  return data as TapeRow[]
}

export async function saveTape(payload: Omit<TapeRow, 'id' | 'created_at'>, tapeId?: string) {
  const query = tapeId ? requireSupabase().from('tapes').update(payload).eq('id', tapeId) : requireSupabase().from('tapes').insert(payload)
  const { error } = await query
  if (error) throw error
}

export async function deleteTape(tapeId: string) {
  const { error } = await requireSupabase().from('tapes').delete().eq('id', tapeId)
  if (error) throw error
}

const opportunitySelection = '*, recommended_tape:tapes!recommended_tape_id(id,title,url), submissions(*)'

export async function fetchOpportunities() {
  const { data, error } = await requireSupabase().from('opportunities').select(opportunitySelection)
  if (error) throw error
  return data as unknown as OpportunityRow[]
}

export async function fetchNewOpportunityCount() {
  const { count, error } = await requireSupabase().from('opportunities').select('id', { count: 'exact', head: true }).eq('status', 'new')
  if (error) throw error
  return count ?? 0
}

export async function fetchScoutRuns(limit = 50) {
  const { data, error } = await requireSupabase().from('scout_runs').select('*')
    .order('started_at', { ascending: false }).limit(limit)
  if (error) throw error
  return data as ScoutRunRow[]
}

export async function fetchLatestScoutRun() {
  const { data, error } = await requireSupabase().from('scout_runs').select('*').not('finished_at', 'is', null)
    .order('started_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data as ScoutRunRow | null
}

export async function setOpportunityStatus(opportunityId: string, status: OpportunityStatus, dismissReason?: string | null) {
  const { error } = await requireSupabase().from('opportunities')
    .update({ status, dismiss_reason: status === 'dismissed' ? dismissReason ?? null : null }).eq('id', opportunityId)
  if (error) throw error
}

export async function markApplied(opportunityId: string, submission: { submitted_on: string; tape_id: string | null; fee_paid_usd: number | null }) {
  const client = requireSupabase()
  const { error: insertError } = await client.from('submissions').insert({ opportunity_id: opportunityId, ...submission })
  if (insertError) throw insertError
  await setOpportunityStatus(opportunityId, 'applied')
}

export async function recordResult(submissionId: string, opportunityId: string, result: SubmissionResult, resultNotes: string | null) {
  const client = requireSupabase()
  const { error } = await client.from('submissions').update({ result, result_notes: resultNotes }).eq('id', submissionId)
  if (error) throw error
  if (result === 'accepted') await setOpportunityStatus(opportunityId, 'accepted')
  else if (result === 'rejected') await setOpportunityStatus(opportunityId, 'rejected')
}

export type { SubmissionRow }
