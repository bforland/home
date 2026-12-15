import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { ListingImportRow } from '../lib/database'
import { fetchLatestListingImport, triggerListingImport } from '../lib/setsApi'
import { ActivityHeatmap } from './ActivityHeatmap'
import { fetchNewOpportunityCount } from '../lib/opportunitiesApi'
import { requireSupabase } from '../lib/supabase'

function SyncStatus() {
  const [latestImport, setLatestImport] = useState<ListingImportRow | null>(null)
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let active = true
    void fetchLatestListingImport().then(importRow => { if (active) setLatestImport(importRow) })
      .catch((loadError: unknown) => { if (active) setError(String(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function syncNow() {
    setSyncing(true)
    setError('')
    try {
      await triggerListingImport()
      setLatestImport(await fetchLatestListingImport())
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : String(syncError))
      try { setLatestImport(await fetchLatestListingImport()) } catch { /* Keep the actionable sync error. */ }
    } finally { setSyncing(false) }
  }

  const hoursAgo = latestImport ? Math.max(0, Math.floor((Date.now() - new Date(latestImport.finished_at ?? latestImport.started_at).getTime()) / 3600000)) : 0
  const status = loading ? 'Checking listings…' : !latestImport ? 'Never synced'
    : latestImport.status === 'failed' ? `Last sync failed: ${latestImport.error ?? 'Unknown error'}`
      : latestImport.status === 'running' ? 'Listings sync in progress'
        : `Listings synced ${hoursAgo < 1 ? 'less than 1 h' : `${hoursAgo} h`} ago`
  return <aside className="sync-status"><span role="status">{status}</span><button onClick={() => void syncNow()} disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>{error && <p role="alert">{error}</p>}</aside>
}

export function AppShell({ children }: { children: ReactNode }) {
  const [error, setError] = useState('')
  const [newCount, setNewCount] = useState(0)
  const { pathname } = useLocation()
  useEffect(() => {
    let active = true
    void fetchNewOpportunityCount().then(count => { if (active) setNewCount(count) }).catch(() => { if (active) setNewCount(0) })
    return () => { active = false }
  }, [pathname])
  async function signOut() {
    const { error: signOutError } = await requireSupabase().auth.signOut()
    if (signOutError) setError(signOutError.message)
  }
  return <div className="tracker"><header className="app-header"><a href="../">Comedy tracker</a><nav aria-label="Tracker"><NavLink to="/" end>Feed</NavLink><NavLink to="/log">Log a set</NavLink><NavLink to="/opportunities">Opportunities{newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}</NavLink><NavLink to="/profile">Profile</NavLink><button onClick={() => void signOut()}>Sign out</button></nav></header>
    {error && <p role="alert">{error}</p>}{(pathname === '/' || pathname === '/log') && <ActivityHeatmap />}<SyncStatus /><main>{children}</main>
  </div>
}
