import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { CELEBRATE_EVENT } from '../lib/celebrate'
import { useScrollMemory } from '../lib/useScrollMemory'
import type { ListingImportRow } from '../lib/database'
import { fetchLatestListingImport, triggerListingImport } from '../lib/setsApi'
import { ActivityHeatmap } from './ActivityHeatmap'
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

const icons = {
  feed: <path d="M4 6h16M4 12h16M4 18h10" />,
  log: <><path d="M12 3v10" /><rect x="9" y="3" width="6" height="10" rx="3" /><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" /></>,
  bits: <><path d="M9 6h11M13 12h7M9 18h11" /><circle cx="5" cy="6" r="1" /><circle cx="9" cy="12" r="1" /><circle cx="5" cy="18" r="1" /></>,
  opportunities: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
}

function TabBar({ newCount }: { newCount: number }) {
  const tabs = [
    { to: '/', label: 'Feed', icon: icons.feed, end: true },
    { to: '/log', label: 'Log', icon: icons.log },
    { to: '/bits', label: 'Bits', icon: icons.bits },
    { to: '/opportunities', label: 'Opportunities', icon: icons.opportunities },
    { to: '/profile', label: 'Profile', icon: icons.profile },
  ]
  return <nav className="tab-bar" aria-label="Tracker tabs">
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><defs>
      <linearGradient id="tab-active-gradient" gradientUnits="userSpaceOnUse" x1="2" y1="4" x2="22" y2="20">
        <stop offset="0" stopColor="var(--gold-1)" /><stop offset="0.5" stopColor="var(--gold-2)" /><stop offset="1" stopColor="var(--gold-3)" />
      </linearGradient></defs></svg>
    {tabs.map(tab => <NavLink key={tab.to} to={tab.to} end={tab.end}>
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tab.icon}</svg>
    <span>{tab.label}</span>{tab.to === '/opportunities' && newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}
  </NavLink>)}</nav>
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
