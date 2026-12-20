import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { describeSchedule, formatTime, WEEKDAY_NAMES } from '../../../../supabase/functions/_shared/micSchedule'
import type { MicSeriesRow, MicWatchVenueRow } from '../lib/database'
import { LoadingBar } from '../components/LoadingBar'
import { Switch } from '../components/Switch'
import { TopAppBar } from '../components/TopAppBar'
import { haptic } from '../lib/haptics'
import { useCached } from '../lib/useCached'
import { deleteWithUndo, useHiddenRows } from '../lib/snackbar'
import { draftFromMic, emptyMicDraft, sortMics, validateMicDraft, type MicDraft } from '../lib/mics'
import {
  addWatchVenue, deleteMic, deleteWatchVenue, fetchMics, fetchNextMicDates, fetchWatchVenues, saveMic, setMicActive,
} from '../lib/micsApi'

const message = (error: unknown) => error instanceof Error ? error.message : String(error)
// Same style as describeSchedule ("Thu, Dec 17, 7:30 pm"), in the phone's time zone.
function formatNext(iso: string) {
  const date = new Date(iso)
  const day = date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  return `${day}, ${formatTime(`${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`)}`
}
const formatDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function MicForm({ mic, onDone, onCancel }: { mic?: MicSeriesRow; onDone: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<MicDraft>(mic ? draftFromMic(mic) : emptyMicDraft)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const change = <Field extends keyof MicDraft>(field: Field, value: MicDraft[Field]) => setDraft(current => ({ ...current, [field]: value }))
  async function submit(event: FormEvent) {
    event.preventDefault()
    const { error: validationError, payload } = validateMicDraft(draft)
    setError(validationError ?? '')
    if (validationError) return
    setSaving(true)
    try { await saveMic(payload, mic?.id); onDone() }
    catch (saveError) { setError(message(saveError)) }
    finally { setSaving(false) }
  }
  const { recurrence } = draft
  return <form onSubmit={submit} noValidate className="panel mic-form">
    <fieldset disabled={saving}><legend>{mic ? 'Edit mic' : 'Add a mic'}</legend>
      <label>Name<input value={draft.title} placeholder="Freak Train" onChange={event => change('title', event.target.value)} /></label>
      <label>Venue<input value={draft.venueName} placeholder="The Bug Theatre" onChange={event => change('venueName', event.target.value)} /></label>
      <label>How often<select value={recurrence} onChange={event => change('recurrence', event.target.value as MicDraft['recurrence'])}>
        <option value="once">One date only</option><option value="weekly">Every week</option>
        <option value="biweekly">Every other week</option><option value="monthly">Once a month</option></select></label>
      {recurrence === 'monthly' && <label>Which week<select value={draft.weekOfMonth} onChange={event => change('weekOfMonth', event.target.value)}>
        <option value="1">First</option><option value="2">Second</option><option value="3">Third</option><option value="4">Fourth</option>
        <option value="5">Fifth</option><option value="-1">Last</option></select></label>}
      {(recurrence === 'weekly' || recurrence === 'monthly') && <label>Day<select value={draft.weekday} onChange={event => change('weekday', event.target.value)}>
        <option value="">Pick a day</option>{WEEKDAY_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label>}
      {(recurrence === 'once' || recurrence === 'biweekly') && <label>{recurrence === 'once' ? 'Date' : 'One date it runs'}<input type="date" value={draft.onDate} onChange={event => change('onDate', event.target.value)} /></label>}
      <label>Show starts<input type="time" value={draft.startTime} onChange={event => change('startTime', event.target.value)} /></label>
      <details open={Boolean(mic)}><summary>More details</summary><div className="mic-more">
        <label>Sign-up<input value={draft.signup} placeholder="List at 7 pm, first 12 get 5 min" onChange={event => change('signup', event.target.value)} /></label>
        <label>Address<input value={draft.address} onChange={event => change('address', event.target.value)} /></label>
        <label>City<input value={draft.city} onChange={event => change('city', event.target.value)} /></label>
        <label>Link<input type="url" value={draft.sourceUrl} placeholder="https://" onChange={event => change('sourceUrl', event.target.value)} /></label>
        <label>Notes<textarea value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      </div></details>
      <div className="actions"><button type="submit">{saving ? 'Saving…' : mic ? 'Save mic' : 'Add mic'}</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

function MicCard({ mic, next, onEdit, onChanged }: { mic: MicSeriesRow; next: string | undefined; onEdit: () => void; onChanged: () => void }) {
  const [error, setError] = useState('')
  // The switch flips at once; the list reloads behind it, and a failure flips it back.
  const [active, setActive] = useState(mic.active)
  useEffect(() => setActive(mic.active), [mic.active])
  function toggle(next: boolean) {
    haptic()
    setActive(next)
    setError('')
    setMicActive(mic.id, next).then(onChanged).catch((actionError: unknown) => { setActive(!next); setError(message(actionError)) })
  }
  return <div className={`panel mic-card${active ? '' : ' mic-off'}`}>
    <div className="mic-card-head">
      <h3>{mic.source_url ? <a href={mic.source_url} target="_blank" rel="noreferrer">{mic.title}</a> : mic.title}</h3>
      <Switch checked={active} onChange={toggle} label={`Show ${mic.title} in the Log picker`} />
    </div>
    <p>{[mic.venue_name, mic.city].filter(Boolean).join(' · ')}</p>
    <p>{describeSchedule(mic)}{!active ? ' · switched off' : !next ? (mic.recurrence === 'once' ? ' · past' : ' · no dates coming up')
      : mic.recurrence === 'once' ? null : <> · next <strong>{formatNext(next)}</strong></>}</p>
    {mic.signup && <p>Sign-up: {mic.signup}</p>}
    {mic.notes && <p className="preserve-text">{mic.notes}</p>}
    <p className="mic-source">{mic.source === 'scout' ? `Found by the scout ${formatDay(mic.created_at)}` : 'Added by you'}</p>
    <div className="actions">
      <button onClick={onEdit}>Edit</button>
      <button className="destructive" onClick={() => deleteWithUndo({ ids: [mic.id], text: 'Mic deleted', commit: () => deleteMic(mic.id), onCommitted: onChanged })}>Delete</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>
}

function PlaceForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [draft, setDraft] = useState({ name: '', url: '', notes: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const name = draft.name.trim()
    const url = draft.url.trim()
    if (!name) { setError('Add the venue or producer.'); return }
    if (url && !/^https?:\/\/\S+$/i.test(url)) { setError('The link must be a web address starting with https://.'); return }
    setSaving(true)
    try { await addWatchVenue({ name, url: url || null, notes: draft.notes.trim() || null }); onDone() }
    catch (addError) { setError(message(addError)) }
    finally { setSaving(false) }
  }
  return <form onSubmit={submit} noValidate className="panel"><fieldset disabled={saving}><legend>Add a place the scout checks</legend>
      <label>Venue or producer<input value={draft.name} placeholder="Spirit Hound Highlands" onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <label>Page to check<input type="url" value={draft.url} placeholder="https://" onChange={event => setDraft({ ...draft, url: event.target.value })} /></label>
      <label>What to look for<input value={draft.notes} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
      <div className="actions"><button type="submit">{saving ? 'Saving…' : 'Add place'}</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

function WatchList({ venues: allVenues, loadError, reload }: { venues: MicWatchVenueRow[]; loadError: string; reload: () => Promise<void> }) {
  const hidden = useHiddenRows()
  const venues = allVenues.filter(venue => !hidden.has(venue.id))
  return <section className="watch-list"><h2>Places the scout checks every run</h2>
    <p>Venues and producers that put on mics. The scout opens each page first on every run and adds new mics and dates it finds.</p>
    {venues.length === 0 && <p>None yet.</p>}
    <ul>{venues.map(venue => <li key={venue.id}>
      {venue.url ? <a href={venue.url} target="_blank" rel="noreferrer">{venue.name}</a> : venue.name}
      {venue.notes && <> · <span>{venue.notes}</span></>}{venue.source === 'scout' && <span className="mic-source"> · added by the scout</span>}
      {' '}<button className="link-button" onClick={() => deleteWithUndo({ ids: [venue.id], text: 'Place removed', commit: () => deleteWatchVenue(venue.id), onCommitted: () => void reload() })}>Remove</button>
    </li>)}</ul>
    {loadError && <p role="alert">{loadError}</p>}
  </section>
}

export function Mics() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const fromLog = params.has('add')
  const { data, error, loading, refresh } = useCached('mics', async () => {
    const [rows, dates] = await Promise.all([fetchMics(), fetchNextMicDates(new Date())])
    return { rows, next: dates }
  })
  const hidden = useHiddenRows()
  const mics = (data?.rows ?? []).filter(mic => !hidden.has(mic.id))
  const next = data?.next ?? new Map<string, string>()
  // Cards hold their places while the screen is open, so switching a mic off doesn't send it to the
  // bottom from under your finger. A new mic, or the next visit, sorts the list afresh.
  const order = useRef<string[]>([])
  const sorted = sortMics(mics, next, mic => mic.id)
  if (sorted.some(mic => !order.current.includes(mic.id))) order.current = sorted.map(mic => mic.id)
  const place = new Map(order.current.map((id, index) => [id, index]))
  const shown = [...mics].sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
  // 'new' and 'place' are the two add forms at the top; a mic id is that mic's inline edit form.
  const [editing, setEditing] = useState<string | null>(params.get('add') ? 'new' : null)
  const watch = useCached('mics:watch', fetchWatchVenues)
  const reload = refresh
  const close = () => { setEditing(null); if (params.has('add')) setParams({}, { replace: true }) }
  // Added from the Log picker: go straight back so the new mic is there to pick.
  const done = () => { if (fromLog && editing === 'new') { navigate('/log'); return } close(); void reload() }
  return <section><TopAppBar back="/profile" title="Your mics" />
    <p>Open mics denverstandup.com doesn't list, added by you or the scout. Each one shows up in the Log picker on its dates.</p>
    <div className="mic-list">
      {editing === 'new' ? <MicForm onDone={done} onCancel={close} />
        : editing === 'place' ? <PlaceForm onDone={() => { setEditing(null); void watch.refresh() }} onCancel={close} />
        : <div className="actions mic-actions"><button className="primary" onClick={() => setEditing('new')}>Add a mic</button><button onClick={() => setEditing('place')}>Add place</button></div>}
      {loading && <LoadingBar label="Loading your mics" />}{error && <p role="alert">{error}</p>}
      {data && mics.length === 0 && <p>No mics yet.</p>}
      {shown.map(mic => editing === mic.id
        ? <MicForm key={mic.id} mic={mic} onDone={done} onCancel={close} />
        : <MicCard key={mic.id} mic={mic} next={next.get(mic.id)} onEdit={() => setEditing(mic.id)} onChanged={() => void reload()} />)}
    </div>
    <WatchList venues={watch.data ?? []} loadError={watch.error} reload={watch.refresh} />
  </section>
}
