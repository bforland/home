import type { BitVersionRow } from './bitVersions'
import { requireSupabase } from './supabase'

const versionSelection = '*, set:sets(id, performed_at, kind, recorder_share_url, venue:venues(name), listing:listings(title))'

export async function fetchVersionsForBit(bitId: string) {
  const { data, error } = await requireSupabase().from('bit_versions').select(versionSelection).eq('bit_id', bitId)
  if (error) throw error
  return data as unknown as BitVersionRow[]
}

export async function setStarredVersion(bitId: string, versionId: string | null) {
  const { error } = await requireSupabase().from('bits').update({ starred_version_id: versionId }).eq('id', bitId)
  if (error) throw error
}

// Editing a version by hand makes it yours: the automatic split will never overwrite it, and its
// text no longer points at a stretch of the transcript.
export async function saveVersionEdits(versionId: string, changes: { body: string; label?: string | null; written_on?: string }) {
  const { error } = await requireSupabase().from('bit_versions')
    .update({ ...changes, source: 'manual', spans: null, needs_review: false }).eq('id', versionId)
  if (error) throw friendlyVersionError(error)
}

export async function confirmVersion(versionId: string) {
  const { error } = await requireSupabase().from('bit_versions').update({ needs_review: false }).eq('id', versionId)
  if (error) throw error
}

export async function createVersion(input: { bit_id: string; set_id: string | null; label: string | null; body: string; written_on: string }) {
  const { data, error } = await requireSupabase().from('bit_versions').insert({ ...input, source: 'manual' }).select('id').single()
  if (error) throw friendlyVersionError(error)
  return (data as { id: string }).id
}

export async function deleteVersion(versionId: string) {
  const { error } = await requireSupabase().from('bit_versions').delete().eq('id', versionId)
  if (error) throw error
}

export interface LinkableSet { id: string; performed_at: string; venue: { name: string } | null; listing: { title: string } | null }

export async function fetchLinkableSets() {
  const { data, error } = await requireSupabase().from('sets').select('id, performed_at, venue:venues(name), listing:listings(title)')
    .order('performed_at', { ascending: false }).limit(200)
  if (error) throw error
  return data as unknown as LinkableSet[]
}

function friendlyVersionError(error: { code?: string; message: string }) {
  return new Error(error.code === '23505' ? 'That set already has a version of this bit.' : error.message)
}
