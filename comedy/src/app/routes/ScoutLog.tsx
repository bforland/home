import { Link } from 'react-router-dom'
import { LoadingBar } from '../components/LoadingBar'
import { fetchScoutRuns } from '../lib/opportunitiesApi'
import { useCached } from '../lib/useCached'
import { Icon } from '../components/Icon'

export function ScoutLog() {
  const { data: runs, error } = useCached('scout-runs', () => fetchScoutRuns())

  return <section className="scout-log">
    <p><Link className="pane-back" to="/opportunities"><Icon name="arrow_back" size={18} />Opportunities</Link></p>
    <h1>Scout log</h1>
    {error && <p role="alert">{error}</p>}
    {!runs && !error && <LoadingBar label="Loading the scout log" />}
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
