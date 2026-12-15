import { useState } from 'react'
import { ListingPicker } from '../components/ListingPicker'
import { SetForm } from '../components/SetForm'
import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { emptySetDraft, type SetDraft } from '../lib/setForm'

function titleFor(kind: SetKind | null) {
  if (kind === 'open_mic') return 'Log an open mic'
  if (kind && isShowKind(kind)) return 'Log a show'
  return 'Log a set'
}

export function LogSet() {
  const [draft, setDraft] = useState<SetDraft | null>(null)
  const [kind, setKind] = useState<SetKind | null>(null)
  function start(nextDraft: SetDraft | null) { setDraft(nextDraft); setKind(nextDraft?.kind ?? null) }
  return <section><h1>{titleFor(kind)}</h1>{draft ? <><button onClick={() => start(null)}>Back to listings</button><SetForm initialDraft={draft} onKindChange={setKind} /></>
    : <ListingPicker onPick={start} onManual={() => start(emptySetDraft(new Date()))} />}</section>
}
