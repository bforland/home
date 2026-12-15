import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import type { ListingImportRow } from '../lib/database'
import { fetchLatestListingImport, triggerListingImport } from '../lib/setsApi'
import { ActivityHeatmap } from './ActivityHeatmap'
import { fetchNewOpportunityCount } from '../lib/opportunitiesApi'
import { signOut } from '../lib/session'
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
  opportunities: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  profile: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
}

function TabBar({ newCount }: { newCount: number }) {
  const tabs = [
    { to: '/', label: 'Feed', icon: icons.feed, end: true },
    { to: '/log', label: 'Log', icon: icons.log },
    { to: '/opportunities', label: 'Opportunities', icon: icons.opportunities },
    { to: '/profile', label: 'Profile', icon: icons.profile },
  ]
  return <nav className="tab-bar" aria-label="Tracker tabs">{tabs.map(tab => <NavLink key={tab.to} to={tab.to} end={tab.end}>
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{tab.icon}</svg>
    <span>{tab.label}</span>{tab.to === '/opportunities' && newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}
  </NavLink>)}</nav>
}

export function AppShell({ children }: { children: ReactNode }) {
  const [error, setError] = useState('')
  const [newCount, setNewCount] = useState(0)
  const [hasShare, setHasShare] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    let active = true
    void fetchNewOpportunityCount().then(count => { if (active) setNewCount(count) }).catch(() => { if (active) setNewCount(0) })
    void loadPendingShare().then(pending => { if (active) setHasShare(pending !== null) }).catch(() => { if (active) setHasShare(false) })
    return () => { active = false }
  }, [pathname])
  async function handleSignOut() {
    try { await signOut() } catch (signOutError) { setError(signOutError instanceof Error ? signOutError.message : String(signOutError)) }
  }
  return <div className="tracker"><header className="app-header"><a href="../">Comedy tracker</a><nav className="top-nav" aria-label="Tracker"><NavLink to="/" end>Feed</NavLink><NavLink to="/log">Log a set</NavLink><NavLink to="/opportunities">Opportunities{newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}</NavLink><NavLink to="/profile">Profile</NavLink><button onClick={() => void handleSignOut()}>Sign out</button></nav></header>
    {error && <p role="alert">{error}</p>}
    {hasShare && pathname !== '/log' && <p className="panel share-banner" role="status">A recording from Recorder is waiting. <Link to="/log">Log it now</Link></p>}
    {(pathname === '/' || pathname === '/log') && <ActivityHeatmap />}<SyncStatus /><main>{children}</main>
    <TabBar newCount={newCount} />
  </div>
}
