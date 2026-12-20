import { useEffect, useState, type FormEvent } from 'react'
import { Goals } from '../components/Goals'
import { LoadingBar } from '../components/LoadingBar'
import { readCache, useCached, writeCache } from '../lib/useCached'
import { signOut } from '../lib/session'
import type { ComedianProfileRow, TapeRow } from '../lib/database'
import { deleteTape, fetchProfile, fetchTapes, saveProfile, saveTape } from '../lib/opportunitiesApi'
import {
  bioStatus, draftFromProfile, draftFromTape, emptyProfileDraft, emptyTapeDraft, validateProfileDraft, validateTapeDraft,
  type ProfileDraft, type TapeDraft,
} from '../lib/profile'
import { Icon } from '../components/Icon'
import { TopAppBar } from '../components/TopAppBar'
import { TransitionLink } from '../components/TransitionLink'
import { deleteWithUndo, useHiddenRows } from '../lib/snackbar'

function WordCount({ text, target }: { text: string; target: number }) {
  const { count, state } = bioStatus(text, target)
  return <small aria-live="polite" className={state === 'over' ? 'over-limit' : undefined}>{count} / {target} words{state === 'over' ? ' (over target)' : ''}</small>
}

function ProfileForm() {
  // The form opens with the last saved profile at once; a refresh only fills it in if it was empty.
  const cached = readCache<ComedianProfileRow | null>('profile')
  const [draft, setDraft] = useState<ProfileDraft>(() => cached === undefined ? emptyProfileDraft : draftFromProfile(cached))
  const [loading, setLoading] = useState(cached === undefined)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!loading) return
    let active = true
    void fetchProfile().then(row => { writeCache('profile', row); if (active) setDraft(draftFromProfile(row)) })
      .catch((loadError: unknown) => { if (active) setErrors([String(loadError)]) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
    // Only the first load; later edits are the person's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const change = <Field extends keyof ProfileDraft>(field: Field, value: ProfileDraft[Field]) => { setDraft(current => ({ ...current, [field]: value })); setMessage('') }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const { errors: validationErrors, payload } = validateProfileDraft(draft)
    setErrors(validationErrors)
    if (validationErrors.length) return
    setSaving(true)
    try { await saveProfile(payload); writeCache('profile', { ...readCache<ComedianProfileRow>('profile'), ...payload }); setMessage('Profile saved.') }
    catch (saveError) { setErrors([saveError instanceof Error ? saveError.message : String(saveError)]) }
    finally { setSaving(false) }
  }

  if (loading) return <LoadingBar label="Loading your profile" />
  return <form onSubmit={submit} noValidate>
    <fieldset disabled={saving}><legend>About you</legend>
      <label>Home city<input value={draft.homeCity} onChange={event => change('homeCity', event.target.value)} /></label>
      <label>Travel radius (miles)<input type="number" min="0" step="1" value={draft.travelRadiusMiles} onChange={event => change('travelRadiusMiles', event.target.value)} /></label>
      <label className="check-row"><input type="checkbox" checked={draft.willingToFly} onChange={event => change('willingToFly', event.target.checked)} />Willing to fly</label>
      <label>Material<select value={draft.materialRating} onChange={event => change('materialRating', event.target.value as ProfileDraft['materialRating'])}>
        <option value="clean">Clean</option><option value="mostly_clean">Mostly clean</option><option value="dirty">Dirty</option></select></label>
      <label>Ready set lengths (minutes, comma-separated)<input value={draft.readySetMinutes} placeholder="5, 10, 20" onChange={event => change('readySetMinutes', event.target.value)} /></label>
      <label>Years performing<input type="number" min="0" step="1" value={draft.yearsPerforming} onChange={event => change('yearsPerforming', event.target.value)} /></label>
      <label>Blackout dates (one per line: YYYY-MM-DD, or YYYY-MM-DD to YYYY-MM-DD)<textarea value={draft.blackoutText} onChange={event => change('blackoutText', event.target.value)} /></label>
      <label>Credits<textarea value={draft.credits} onChange={event => change('credits', event.target.value)} /></label>
      <label>Bio, 50 words<textarea value={draft.bio50} onChange={event => change('bio50', event.target.value)} /></label><WordCount text={draft.bio50} target={50} />
      <label>Bio, 150 words<textarea value={draft.bio150} onChange={event => change('bio150', event.target.value)} /></label><WordCount text={draft.bio150} target={150} />
      <label>Bio, 300 words<textarea value={draft.bio300} onChange={event => change('bio300', event.target.value)} /></label><WordCount text={draft.bio300} target={300} />
      <label>Notes for the scout (preferences, things to avoid)<textarea value={draft.notesForScout} onChange={event => change('notesForScout', event.target.value)} /></label>
      <button type="submit">{saving ? 'Saving…' : 'Save profile'}</button>
    </fieldset>
    {errors.map(message => <p role="alert" key={message}>{message}</p>)}{message && <p role="status">{message}</p>}
  </form>
}

function TapeForm({ tape, onDone, onCancel }: { tape?: TapeRow; onDone: () => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState<TapeDraft>(tape ? draftFromTape(tape) : emptyTapeDraft)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const change = <Field extends keyof TapeDraft>(field: Field, value: TapeDraft[Field]) => setDraft(current => ({ ...current, [field]: value }))
  async function submit(event: FormEvent) {
    event.preventDefault()
    const { errors: validationErrors, payload } = validateTapeDraft(draft)
    setErrors(validationErrors)
    if (validationErrors.length) return
    setSaving(true)
    try {
      await saveTape(payload, tape?.id)
      if (!tape) setDraft(emptyTapeDraft)
      onDone()
    } catch (saveError) { setErrors([saveError instanceof Error ? saveError.message : String(saveError)]) }
    finally { setSaving(false) }
  }
  return <form onSubmit={submit} noValidate className="panel">
    <fieldset disabled={saving}><legend>{tape ? 'Edit tape' : 'Add a tape'}</legend>
      <label>Title<input value={draft.title} onChange={event => change('title', event.target.value)} /></label>
      <label>Link (https)<input type="url" value={draft.url} onChange={event => change('url', event.target.value)} /></label>
      <label>Minutes<input type="number" min="0" step="0.5" value={draft.minutes} onChange={event => change('minutes', event.target.value)} /></label>
      <label>Recorded on<input type="date" value={draft.recordedOn} onChange={event => change('recordedOn', event.target.value)} /></label>
      <label className="check-row"><input type="checkbox" checked={draft.isClean} onChange={event => change('isClean', event.target.checked)} />Clean</label>
      <label className="check-row"><input type="checkbox" checked={draft.isUnedited} onChange={event => change('isUnedited', event.target.checked)} />Unedited, single take</label>
      <label>Notes<textarea value={draft.notes} onChange={event => change('notes', event.target.value)} /></label>
      <div className="actions"><button type="submit">{saving ? 'Saving…' : tape ? 'Save tape' : 'Add tape'}</button>{onCancel && <button type="button" onClick={onCancel}>Cancel</button>}</div>
    </fieldset>
    {errors.map(message => <p role="alert" key={message}>{message}</p>)}
  </form>
}

function Tapes() {
  const { data, error: loadError, loading, refresh } = useCached('tapes', fetchTapes)
  const hidden = useHiddenRows()
  const tapes = (data ?? []).filter(tape => !hidden.has(tape.id))
  const [editingId, setEditingId] = useState<string | null>(null)
  const [actionError, setError] = useState('')
  const error = actionError || loadError
  async function reload() {
    await refresh()
    setError('')
    setEditingId(null)
  }
  function remove(tape: TapeRow) {
    deleteWithUndo({ ids: [tape.id], text: 'Tape deleted', commit: () => deleteTape(tape.id), onCommitted: () => void refresh() })
  }
  return <section><h2>Tapes</h2>
    {loading && <LoadingBar label="Loading tapes" />}{error && <p role="alert">{error}</p>}
    {data && tapes.length === 0 && <p>No tapes yet. Add at least one so the scout can recommend it.</p>}
    {tapes.map(tape => editingId === tape.id ? <TapeForm key={tape.id} tape={tape} onDone={() => void reload()} onCancel={() => setEditingId(null)} />
      : <div className="panel tape-row" key={tape.id}>
        <h3><a href={tape.url} target="_blank" rel="noreferrer">{tape.title}</a></h3>
        <p>{[tape.minutes && `${tape.minutes} min`, tape.is_clean ? 'clean' : 'not clean', tape.is_unedited && 'unedited', tape.recorded_on].filter(Boolean).join(' · ')}</p>
        {tape.notes && <p className="preserve-text">{tape.notes}</p>}
        <div className="actions"><button onClick={() => setEditingId(tape.id)}>Edit</button><button className="destructive" onClick={() => remove(tape)}>Delete</button></div>
      </div>)}
    <TapeForm onDone={() => void reload()} />
  </section>
}

function SignOut() {
  const [error, setError] = useState('')
  return <section><h2>Account</h2><button onClick={() => void signOut().catch((signOutError: unknown) => setError(signOutError instanceof Error ? signOutError.message : String(signOutError)))}>Sign out</button>{error && <p role="alert">{error}</p>}</section>
}

export function Profile() {
  return <section><TopAppBar back="/" title="Profile" /><Goals /><p><a className="public-profile-link" href="../" target="_blank" rel="noreferrer">Public profile<Icon name="open_in_new" size="1em" /></a> · <TransitionLink kind="nav-forward" to="/mics">Your mics and the scout's watch list</TransitionLink></p><p>The scout reads this to decide what fits you. None of it appears on your public profile.</p><ProfileForm /><Tapes /><SignOut /></section>
}
