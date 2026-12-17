import { useEffect, useState } from 'react'
import { splitScheduler, type SplitOutcome } from '../lib/autoSplit'

type State = { kind: 'idle' } | { kind: 'running' } | { kind: 'done'; outcome: SplitOutcome } | { kind: 'failed'; message: string }

export function splitSummary(outcome: SplitOutcome): string {
  if (outcome.status === 'skipped') return ''
  const parts = [outcome.versions === 1 ? 'Found 1 bit in the transcript' : `Found ${outcome.versions} bits in the transcript`]
  if (outcome.needs_review) parts.push(`${outcome.needs_review} to check`)
  if (outcome.added_to_outline) parts.push(`added ${outcome.added_to_outline} to the outline`)
  if (outcome.not_found) parts.push(`${outcome.not_found} couldn't be placed`)
  return parts.join(' · ')
}

// One line under the outline saying what the automatic split is doing.
export function SplitStatus({ setId, initialError, onOutlineChanged }: { setId: string; initialError: string | null; onOutlineChanged: () => void }) {
  const [state, setState] = useState<State>(() => splitScheduler.isPending(setId) ? { kind: 'running' }
    : initialError ? { kind: 'failed', message: initialError } : { kind: 'idle' })
  useEffect(() => splitScheduler.subscribe((id, phase, detail) => {
    if (id !== setId) return
    if (phase === 'running') setState({ kind: 'running' })
    else if (phase === 'failed') setState({ kind: 'failed', message: String(detail) })
    else {
      const outcome = detail as SplitOutcome
      setState({ kind: 'done', outcome })
      if (outcome.status === 'split' && outcome.added_to_outline > 0) onOutlineChanged()
    }
  }), [setId, onOutlineChanged])

  if (state.kind === 'running') return <p className="split-status" role="status"><span className="thinking">Matching the transcript to your bits…</span></p>
  if (state.kind === 'failed') return <p className="split-status" role="alert">Couldn't split the transcript into bits: {state.message}{' '}
    <button type="button" onClick={() => splitScheduler.schedule(setId, 0)}>Retry</button></p>
  if (state.kind === 'done') {
    const summary = splitSummary(state.outcome)
    return summary ? <p className="split-status" role="status">{summary}</p> : null
  }
  return null
}
