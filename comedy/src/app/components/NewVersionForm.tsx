import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { byDateDesc, type BitVersionRow } from '../lib/bitVersions'
import { createVersion, fetchLinkableSets, saveVersionEdits, type LinkableSet } from '../lib/bitVersionsApi'
import { BulletTextarea } from './BulletTextarea'
import { Icon } from './Icon'

const denverDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(new Date(iso))
const today = () => new Intl.DateTimeFormat('en-CA').format(new Date())
const linkableSetLabel = (set: LinkableSet) =>
  `${new Date(set.performed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} · ${set.venue?.name ?? set.listing?.title ?? 'Set'}`

// Write or paste a version by hand: a draft, or the text of a performance the split missed.
export function NewVersionForm({ bitId, bitTitle, versions, starredId, showBack, onCreated }: {
  bitId: string
  bitTitle: string
  versions: BitVersionRow[]
  starredId: string | null
  showBack: boolean
  onCreated: () => Promise<void>
}) {
  const navigate = useNavigate()
  const starred = versions.find(version => version.id === starredId) ?? null
  const latest = [...versions].sort(byDateDesc)[0] ?? null
  const [startFrom, setStartFrom] = useState<'blank' | 'starred' | 'latest'>('blank')
  const [body, setBody] = useState('')
  const [label, setLabel] = useState('')
  const [writtenOn, setWrittenOn] = useState(today())
  const [setId, setSetId] = useState('')
  const [sets, setSets] = useState<LinkableSet[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { void fetchLinkableSets().then(setSets).catch(() => setSets([])) }, [])

  const existing = setId ? versions.find(version => version.set_id === setId) ?? null : null

  function chooseStart(choice: 'blank' | 'starred' | 'latest') {
    setStartFrom(choice)
    setBody(choice === 'starred' ? starred?.body ?? '' : choice === 'latest' ? latest?.body ?? '' : '')
  }

  function chooseSet(id: string) {
    setSetId(id)
    const chosen = sets.find(set => set.id === id)
    if (chosen) setWrittenOn(denverDate(chosen.performed_at))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!body.trim()) { setError('A version needs some text.'); return }
    setSaving(true)
    setError('')
    try {
      let id: string
      if (existing) { await saveVersionEdits(existing.id, { body: body.trim() }); id = existing.id }
      else id = await createVersion({ bit_id: bitId, set_id: setId || null, label: setId ? null : label.trim() || null, body: body.trim(), written_on: writtenOn })
      await onCreated()
      navigate(`/bits/${bitId}/${id}`, { replace: true })
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : String(saveError)) } finally { setSaving(false) }
  }

  return <section className="pane version-pane" aria-label="New version">
    <div className="pane-head">
      {showBack && <Link className="pane-back" to={`/bits/${bitId}`}><Icon name="arrow_back" size={18} />{bitTitle}</Link>}
      <h2>New version</h2>
      <p className="meta">A draft you've written, or the text of a performance.</p>
    </div>
    <form className="pane-body version-edit" onSubmit={save} noValidate>
      {(starred || latest) && <label>Start from<select value={startFrom} onChange={event => chooseStart(event.target.value as typeof startFrom)}>
        <option value="blank">Blank</option>
        {starred && <option value="starred">The starred version</option>}
        {latest && latest !== starred && <option value="latest">The latest version</option>}
      </select></label>}
      <label>Performance<select value={setId} onChange={event => chooseSet(event.target.value)}>
        <option value="">None: it's a draft</option>
        {sets.map(set => <option key={set.id} value={set.id}>{linkableSetLabel(set)}</option>)}
      </select></label>
      {!setId && <div className="version-edit-row">
        <label>Label<input value={label} maxLength={120} placeholder="e.g. Tighter opener" onChange={event => setLabel(event.target.value)} /></label>
        <label>Date<input type="date" value={writtenOn} onChange={event => setWrittenOn(event.target.value)} /></label>
      </div>}
      {existing && <p className="version-note" role="note">That set already has a version of this bit. Saving replaces its text with yours.</p>}
      <label htmlFor="new-version-text">Text</label>
      <BulletTextarea id="new-version-text" value={body} rows={10} autoFocus onChange={setBody} />
      <div className="actions">
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : existing ? 'Replace its text' : 'Save version'}</button>
        <button type="button" onClick={() => navigate(`/bits/${bitId}`)}>Cancel</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  </section>
}
