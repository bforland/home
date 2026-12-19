import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { CELEBRATE_EVENT } from '../lib/celebrate'
import { useScrollMemory } from '../lib/useScrollMemory'
import type { ListingImportRow } from '../lib/database'
import { fetchLatestListingImport, triggerListingImport } from '../lib/setsApi'
import { ActivityHeatmap } from './ActivityHeatmap'
import { Icon, type IconName } from './Icon'
import { fetchNewOpportunityCount } from '../lib/opportunitiesApi'
import { loadPendingShare } from '../lib/sharedStore'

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

const TABS: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Feed', icon: 'mic', end: true },
  { to: '/log', label: 'Log', icon: 'add' },
  { to: '/bits', label: 'Bits', icon: 'lightbulb' },
  { to: '/opportunities', label: 'Opportunities', icon: 'local_activity' },
  { to: '/profile', label: 'Profile', icon: 'person' },
]

function TabBar({ newCount }: { newCount: number }) {
  return <nav className="tab-bar" aria-label="Tracker tabs">
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><defs>
      <linearGradient id="tab-active-gradient" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="var(--gold-1)" /><stop offset="0.5" stopColor="var(--gold-2)" /><stop offset="1" stopColor="var(--gold-3)" />
      </linearGradient></defs></svg>
    {TABS.map(tab => <NavLink key={tab.to} to={tab.to} end={tab.end}>{({ isActive }) => <>
      <Icon name={tab.icon} filled={isActive} />
      <span>{tab.label}</span>{tab.to === '/opportunities' && newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}
    </>}</NavLink>)}</nav>
}

// The marquee shines once when the app opens and again after a set is logged; a new key restarts
// the CSS animation.
function useShine() {
  const [shine, setShine] = useState(0)
  useEffect(() => {
    const again = () => setShine(count => count + 1)
    window.addEventListener(CELEBRATE_EVENT, again)
    return () => window.removeEventListener(CELEBRATE_EVENT, again)
  }, [])
  return shine
}

export function AppShell({ children }: { children: ReactNode }) {
  const [newCount, setNewCount] = useState(0)
  const [hasShare, setHasShare] = useState(false)
  const { pathname } = useLocation()
  const shine = useShine()
  useScrollMemory()
  useEffect(() => {
    let active = true
    void fetchNewOpportunityCount().then(count => { if (active) setNewCount(count) }).catch(() => { if (active) setNewCount(0) })
    void loadPendingShare().then(pending => { if (active) setHasShare(pending !== null) }).catch(() => { if (active) setHasShare(false) })
    return () => { active = false }
  }, [pathname])
  return <div className="tracker"><header className="app-header"><p className="app-title"><span key={shine} className="app-title-text shine">Comedy tracker</span></p></header>
    {hasShare && pathname !== '/log' && <p className="panel share-banner" role="status">A recording from Recorder is waiting. <Link to="/log">Log it now</Link></p>}
    {(pathname === '/' || pathname === '/log') && <ActivityHeatmap />}{pathname === '/log' && <SyncStatus />}<main>{children}</main>
    <TabBar newCount={newCount} />
  </div>
}
