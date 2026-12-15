import { requireSupabase } from './supabase'

export async function signOut() {
  const { error } = await requireSupabase().auth.signOut()
  if (error) throw error
}
