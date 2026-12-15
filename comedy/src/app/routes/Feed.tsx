import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { SetRow } from '../lib/database'
import { KindBadge } from '../components/KindBadge'
import { describeLoadError } from '../lib/loadError'
import { fetchSetsPage } from '../lib/setsApi'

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

  return <section><h1>Your sets</h1>{sets.map(setRow => <Link className="set-card" to={`/sets/${setRow.id}`} key={setRow.id}>
    <time dateTime={setRow.performed_at}>{new Date(setRow.performed_at).toLocaleString()}</time>
    <h2>{setRow.listing?.title ?? setRow.venue?.name ?? 'Set'}</h2><p>{[setRow.venue?.name, setRow.venue?.city].filter(Boolean).join(' · ')}</p>
    <KindBadge kind={setRow.kind} />
    <p>{setRow.stage_minutes ?? '—'} / {setRow.slot_minutes ?? '—'} minutes (stage / slot)</p>
    {setRow.rating && <p aria-label={`${setRow.rating} out of 5 stars`}>{'★'.repeat(setRow.rating)}</p>}
    <p className="indicators">{[setRow.recorder_share_url && 'Recorder link', setRow.audio_path && 'Audio', setRow.transcript && 'Transcript'].filter(Boolean).join(' · ')}</p>
  </Link>)}
    {loading && <p role="status">Loading…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && sets.length === 0 && <p>No sets yet. <Link to="/log">Log your first set</Link>.</p>}
    {hasMore && <button disabled={loading} onClick={() => void loadMore()}>Load more</button>}
  </section>
}
