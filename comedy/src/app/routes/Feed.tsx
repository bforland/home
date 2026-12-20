import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ActivityHeatmap } from '../components/ActivityHeatmap'
import { Icon } from '../components/Icon'
import { LoadingBar } from '../components/LoadingBar'
import { Marquee } from '../components/Marquee'
import { TopAppBar } from '../components/TopAppBar'
import { TransitionLink } from '../components/TransitionLink'
import type { SetRow } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { describeLoadError } from '../lib/loadError'
import { fetchSetsPage } from '../lib/setsApi'
import { readCache, useCached } from '../lib/useCached'
import { useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'

const PAGE = 20
interface FeedData { sets: SetRow[]; hasMore: boolean }

function formatFeedDate(iso: string) {
  const date = new Date(iso)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

// A refresh fetches as many sets as were showing, so pages added with Load more survive it.
async function loadFeed(): Promise<FeedData> {
  const pageSize = Math.max(PAGE, readCache<FeedData>('sets:feed')?.sets.length ?? 0)
  const sets = await fetchSetsPage({ pageSize })
  return { sets, hasMore: sets.length === pageSize }
}

// The Log set button shrinks to its icon while the list scrolls down and grows back on the way up.
function useShrinkOnScroll() {
  const [shrunk, setShrunk] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const y = window.scrollY
        if (Math.abs(y - last) < 8) return
        setShrunk(y > last && y > 56)
        last = y
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return shrunk
}

export function Feed() {
  const wide = useMediaQuery(WIDE_QUERY)
  const shrunk = useShrinkOnScroll()
  const { data, error, loading, update } = useCached('sets:feed', loadFeed)
  const sets = data?.sets ?? []
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState('')

  async function loadMore() {
    setLoadingMore(true)
    setMoreError('')
    try {
      const results = await fetchSetsPage({ beforePerformedAt: sets.at(-1)?.performed_at })
      update(previous => ({ sets: [...(previous?.sets ?? []), ...results], hasMore: results.length === PAGE }))
    } catch (loadError) { setMoreError(describeLoadError(loadError)) }
    finally { setLoadingMore(false) }
  }

  return <section className="feed">
    {/* On a phone the gold name is the large headline; a wide screen shows it above the rail instead. */}
    <TopAppBar avatar brand={!wide} title={wide ? 'Sets' : <span className="app-title-text">Comedy tracker</span>} headline={wide ? undefined : <Marquee />} />
    <ActivityHeatmap />
    <h2 className="list-subheader">Your sets</h2>
    {sets.length > 0 && <ul className="set-list">{sets.map(setRow => <li key={setRow.id}><TransitionLink kind="nav-forward" className="set-row" to={`/sets/${setRow.id}`}>
    <time dateTime={setRow.performed_at}>{formatFeedDate(setRow.performed_at)}</time>
    <span className="set-row-place">{setRow.venue?.name ?? setRow.listing?.title ?? 'Set'}</span>
    {isShowKind(setRow.kind) && <span className="show-dot" role="img" aria-label="Show" title="Show" />}
  </TransitionLink></li>)}</ul>}
    {(loading || loadingMore) && <LoadingBar label="Loading sets" />}{(error || moreError) && <p role="alert">{moreError || error}</p>}
    {data && sets.length === 0 && <p>No sets yet. <Link to="/log">Log your first set</Link>.</p>}
    {data?.hasMore && <button disabled={loadingMore} onClick={() => void loadMore()}>Load more</button>}
    <TransitionLink kind="nav-fab" to="/log" state={{ from: 'fab' }} className="fab" data-shrunk={shrunk ? 'true' : undefined}>
      <Icon name="add" /><span className="fab-label">Log set</span>
    </TransitionLink>
  </section>
}
