import { useState } from 'react'
import { ListingPicker } from '../components/ListingPicker'
import { SetForm } from '../components/SetForm'
import { emptySetDraft, type SetDraft } from '../lib/setForm'

export function LogSet() {
  const [draft, setDraft] = useState<SetDraft | null>(null)
  return <section><h1>Log a set</h1>{draft ? <><button onClick={() => setDraft(null)}>Back to listings</button><SetForm initialDraft={draft} /></>
    : <ListingPicker onPick={setDraft} onManual={() => setDraft(emptySetDraft(new Date()))} />}</section>
}
