import type { GoalRow } from './database'
import { requireSupabase } from './supabase'

export async function fetchGoals() {
  const { data, error } = await requireSupabase().from('goals').select('*').order('year').order('position')
  if (error) throw error
  return data as GoalRow[]
}

export async function addGoals(year: number, texts: string[], firstPosition: number) {
  const { error } = await requireSupabase().from('goals').insert(texts.map((text, index) => ({ year, text, position: firstPosition + index })))
  if (error) throw error
}

export async function updateGoal(goalId: string, fields: Partial<Pick<GoalRow, 'text' | 'done_at'>>) {
  const { error } = await requireSupabase().from('goals').update(fields).eq('id', goalId)
  if (error) throw error
}

export async function deleteGoal(goalId: string) {
  const { error } = await requireSupabase().from('goals').delete().eq('id', goalId)
  if (error) throw error
}
