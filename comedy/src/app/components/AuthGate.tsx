import { useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { SignIn } from '../routes/SignIn'
import { LoadingBar } from './LoadingBar'

export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) return
    let active = true
    const applySession = (nextSession: Session | null) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
      if (nextSession) {
        const currentUrl = new URL(window.location.href)
        currentUrl.searchParams.delete('code')
        window.history.replaceState(window.history.state, '', currentUrl)
      }
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => applySession(nextSession))
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError(sessionError.message)
      applySession(data.session)
    }).catch((sessionError: unknown) => {
      if (active) {
        setError(sessionError instanceof Error ? sessionError.message : String(sessionError))
        setLoading(false)
      }
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  if (!supabase) return <main className="page-column panel"><h1>Supabase isn't configured yet</h1><p>Add your project URL and public anon key to <code>comedy/.env.local</code>. Follow <code>supabase/README.md</code> for setup, then restart the dev server.</p></main>
  if (loading) return <main className="page-column"><LoadingBar /></main>
  if (!session) return <>{error && <p role="alert">{error}</p>}<SignIn /></>
  return children
}
