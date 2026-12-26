import { useEffect, useMemo, useState, ViewTransition, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useRouteCommitSignal } from '../lib/navigation'
import { fetchNewOpportunityCount } from '../lib/opportunitiesApi'
import { listRecordings } from '../lib/recordingStore'
import { loadPendingShare } from '../lib/sharedStore'
import { useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'
import { useScrollMemory } from '../lib/useScrollMemory'
import { Icon, type IconName } from './Icon'
import { Marquee } from './Marquee'
import { SnackbarHost } from './Snackbar'
import { ShellContext } from './TopAppBar'
import { TransitionLink } from './TransitionLink'

// Three destinations. Each tab stays lit on the screens under it; logging a set is the Sets
// screen's button, and Profile is the avatar in the top app bar.
const TABS: { to: string; label: string; icon: IconName; owns: (path: string) => boolean }[] = [
  { to: '/', label: 'Sets', icon: 'mic', owns: path => path === '/' || path === '/log' || path.startsWith('/sets/') },
  { to: '/bits', label: 'Bits', icon: 'lightbulb', owns: path => path === '/bits' || path.startsWith('/bits/') },
  { to: '/opportunities', label: 'Opportunities', icon: 'local_activity', owns: path => path === '/opportunities' || path === '/scout-log' },
]

// Full-screen dialogs (Log a set, Edit set) cover the nav bar on a phone.
const isFullScreen = (path: string) => path === '/log' || /^\/sets\/[^/]+\/edit$/.test(path)

function NavBar({ newCount }: { newCount: number }) {
  const { pathname } = useLocation()
  return <nav className="tab-bar" aria-label="Main">
    {TABS.map(tab => {
      const here = pathname === tab.to
      const lit = tab.owns(pathname)
      return <TransitionLink key={tab.to} kind="nav-tab" to={tab.to} replace={here} aria-current={here ? 'page' : lit ? 'true' : undefined}>
        <span className="nav-pill"><Icon name={tab.icon} filled={lit} /></span>
        <span className="nav-label">{tab.label}</span>
        {tab.to === '/opportunities' && newCount > 0 && <span className="badge" aria-label={`${newCount} new`}>{newCount}</span>}
      </TransitionLink>
    })}
  </nav>
}

export function AppShell({ children }: { children: ReactNode }) {
  const [newCount, setNewCount] = useState(0)
  const [hasShare, setHasShare] = useState(false)
  const [hasRecording, setHasRecording] = useState(false)
  const { pathname } = useLocation()
  const wide = useMediaQuery(WIDE_QUERY)
  useScrollMemory()
  useRouteCommitSignal()
  useEffect(() => {
    let active = true
    void fetchNewOpportunityCount().then(count => { if (active) setNewCount(count) }).catch(() => { if (active) setNewCount(0) })
    void loadPendingShare().then(pending => { if (active) setHasShare(pending !== null) }).catch(() => { if (active) setHasShare(false) })
    void listRecordings().then(recordings => { if (active) setHasRecording(recordings.length > 0) }).catch(() => { if (active) setHasRecording(false) })
    return () => { active = false }
  }, [pathname])
  const shell = useMemo(() => ({ hasShare, hasRecording }), [hasShare, hasRecording])
  const fullScreen = !wide && isFullScreen(pathname)
  return <ShellContext.Provider value={shell}><div className="tracker" data-full-screen={fullScreen || undefined}>
    {/* On a wide screen the name sits above the navigation rail; on a phone it's the Sets screen's headline. */}
    {wide && <header className="app-header"><p className="app-title"><Marquee /></p></header>}
    <ViewTransition default="none" update={{ 'nav-tab': 'fade-through', 'nav-forward': 'axis-forward', 'nav-back': 'back', 'nav-fab': 'fab-open', 'fab-close': 'fab-close', default: 'none' }}>
      <main>{children}</main>
    </ViewTransition>
    {!fullScreen && <NavBar newCount={newCount} />}
    <SnackbarHost />
  </div></ShellContext.Provider>
}
