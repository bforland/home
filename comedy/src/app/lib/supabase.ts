import { createClient } from '@supabase/supabase-js'

const projectUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
export const isSupabaseConfigured = Boolean(projectUrl && anonKey)
export const supabase = projectUrl && anonKey
  ? createClient(projectUrl, anonKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
  })
  : null

export function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}
