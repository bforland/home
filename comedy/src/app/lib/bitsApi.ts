import type { VersionTime } from './timing'
import type { BitRow, BitUsageRow, OutlineLevel } from './bits'
import { requireSupabase } from './supabase'

export async function fetchBits() {
  const [bits, usage] = await Promise.all([
    requireSupabase().from('bits').select('id, title, parent_id, notes, created_at, starred_version_id').order('title'),
    requireSupabase().from('bit_usage').select('*'),
  ])
  if (bits.error) throw bits.error
  if (usage.error) throw usage.error
  return { bits: bits.data as BitRow[], usage: usage.data as BitUsageRow[] }
}

export async function fetchSetBits(setId: string) {
  const { data, error } = await requireSupabase().from('set_bits')
    .select('position, bit:bits(id, title, parent_id)').eq('set_id', setId).order('position')
  if (error) throw error
  return data as unknown as { position: number; bit: { id: string; title: string; parent_id: string | null } | null }[]
}

// Replaces the set's whole outline in one transaction; new titles become bits in the global list.
export async function saveSetBits(setId: string, items: { title: string; level: OutlineLevel }[]) {
  const { error } = await requireSupabase().rpc('save_set_bits', { p_set_id: setId, p_items: items })
  if (error) throw error
}

export async function createBit(title: string, parentId: string | null = null) {
  const { error } = await requireSupabase().from('bits').insert({ title, parent_id: parentId })
  if (error) throw friendlyBitError(error)
}

export async function renameBit(bitId: string, title: string) {
  const { error } = await requireSupabase().from('bits').update({ title }).eq('id', bitId)
  if (error) throw friendlyBitError(error)
}

export async function deleteBit(bitId: string) {
  const { error } = await requireSupabase().from('bits').delete().eq('id', bitId)
  if (error) throw error
}

function friendlyBitError(error: { code?: string; message: string }) {
  return new Error(error.code === '23505' ? 'There is already a bit with that name here.' : error.message)
}

// How long each timed telling ran (see bit_version_times in the database).
export async function fetchVersionTimes() {
  const { data, error } = await requireSupabase().rpc('bit_version_times')
  if (error) throw error
  return data as VersionTime[]
}
