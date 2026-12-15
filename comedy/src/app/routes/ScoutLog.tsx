import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScoutRunRow } from '../lib/database'
import { describeLoadError } from '../lib/loadError'
import { fetchScoutRuns } from '../lib/opportunitiesApi'

export function ScoutLog() {
  const [runs, setRuns] = useState<ScoutRunRow[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void fetchScoutRuns().then(rows => { if (active) setRuns(rows) })
      .catch((loadError: unknown) => { if (active) setError(describeLoadError(loadError)) })
    return () => { active = false }
  }, [])

  return <section className="scout-log">
    <p><Link to="/opportunities">← Opportunities</Link></p>
    <h1>Scout log</h1>
    {error && <p role="alert">{error}</p>}
    {!runs && !error && <p role="status">Loading…</p>}
    {runs?.length === 0 && <p>The scout hasn't run yet.</p>}
    {runs && runs.length > 0 && <ol className="scout-runs">
      {runs.map(run => <li key={run.id} className="panel">
        <h2><time dateTime={run.started_at}>{new Date(run.started_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></h2>
        <p className="scout-run-counts">{run.finished_at
          ? `${run.saved_count} new · ${run.updated_count} updated · ${run.skipped_count} skipped`
          : 'Did not finish'}</p>
        {run.summary && <p className="preserve-text">{run.summary}</p>}
      </li>)}
    </ol>}
  </section>
}
