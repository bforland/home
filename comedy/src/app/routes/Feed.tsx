import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LoadingBar } from '../components/LoadingBar'
import type { SetRow } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { describeLoadError } from '../lib/loadError'
import { fetchSetsPage } from '../lib/setsApi'
import { readCache, useCached } from '../lib/useCached'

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

export function Feed() {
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

  return <section><h1>Your sets</h1>{sets.length > 0 && <ul className="set-list">{sets.map(setRow => <li key={setRow.id}><Link className="set-row" to={`/sets/${setRow.id}`}>
    <time dateTime={setRow.performed_at}>{formatFeedDate(setRow.performed_at)}</time>
    <span className="set-row-place">{setRow.venue?.name ?? setRow.listing?.title ?? 'Set'}</span>
    {isShowKind(setRow.kind) && <span className="show-dot" role="img" aria-label="Show" title="Show" />}
  </Link></li>)}</ul>}
    {(loading || loadingMore) && <LoadingBar label="Loading sets" />}{(error || moreError) && <p role="alert">{moreError || error}</p>}
    {data && sets.length === 0 && <p>No sets yet. <Link to="/log">Log your first set</Link>.</p>}
    {data?.hasMore && <button disabled={loadingMore} onClick={() => void loadMore()}>Load more</button>}
  </section>
}
