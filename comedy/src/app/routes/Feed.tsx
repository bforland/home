import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { SetRow } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { describeLoadError } from '../lib/loadError'
import { fetchSetsPage } from '../lib/setsApi'

function formatFeedDate(iso: string) {
  const date = new Date(iso)
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

export function Feed() {
  const [sets, setSets] = useState<SetRow[]>([])
  const [loading, setLoading] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void fetchSetsPage().then(results => {
      if (active) { setSets(results); setHasMore(results.length === 20) }
    }).catch((loadError: unknown) => { if (active) setError(describeLoadError(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function loadMore() {
    setLoading(true)
    setError('')
    try {
      const results = await fetchSetsPage({ beforePerformedAt: sets.at(-1)?.performed_at })
      setSets(current => [...current, ...results])
      setHasMore(results.length === 20)
    } catch (loadError) { setError(describeLoadError(loadError)) }
    finally { setLoading(false) }
  }

  return <section><h1>Your sets</h1>{sets.length > 0 && <ul className="set-list">{sets.map(setRow => <li key={setRow.id}><Link className="set-row" to={`/sets/${setRow.id}`}>
    <time dateTime={setRow.performed_at}>{formatFeedDate(setRow.performed_at)}</time>
    <span className="set-row-place">{setRow.venue?.name ?? setRow.listing?.title ?? 'Set'}</span>
    {isShowKind(setRow.kind) && <span className="show-dot" role="img" aria-label="Show" title="Show" />}
  </Link></li>)}</ul>}
    {loading && <p role="status">Loading…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && sets.length === 0 && <p>No sets yet. <Link to="/log">Log your first set</Link>.</p>}
    {hasMore && <button disabled={loading} onClick={() => void loadMore()}>Load more</button>}
  </section>
}
