import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import type { SetKind, VenueRow } from '../lib/database'
import { draftToSetPayload, validateSetDraft, type SetDraft } from '../lib/setForm'
import { isLikelyRecorderInput } from '../lib/recorderLink'
import { createSet, fetchVenues, findOrCreateVenueByName, updateSet, uploadRecording } from '../lib/setsApi'

export function SetForm({ initialDraft, setId, audioPath }: { initialDraft: SetDraft; setId?: string; audioPath?: string | null }) {
  const [draft, setDraft] = useState(initialDraft)
  const [venues, setVenues] = useState<VenueRow[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const savedSetId = useRef(setId)
  const navigate = useNavigate()
  useEffect(() => {
    let active = true
    void fetchVenues().then(results => { if (active) setVenues(results) }).catch((loadError: unknown) => { if (active) setSaveError(String(loadError)) })
    return () => { active = false }
  }, [])

  function changeField<Field extends keyof SetDraft>(field: Field, value: SetDraft[Field]) {
    setDraft(current => ({ ...current, [field]: value }))
    setErrors(current => ({ ...current, [field]: '' }))
  }

  async function saveSet(event: FormEvent) {
    event.preventDefault()
    const validationErrors = validateSetDraft(draft)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length || fileError) return
    setSaving(true)
    setSaveError('')
    try {
      const venueId = draft.venueId || await findOrCreateVenueByName(draft.venueName)
      const payload = draftToSetPayload({ ...draft, venueId })
      if (savedSetId.current) await updateSet(savedSetId.current, payload)
      else savedSetId.current = await createSet(payload)
      if (audioFile) {
        const uploadedPath = await uploadRecording(savedSetId.current, audioFile, audioPath)
        await updateSet(savedSetId.current, { audio_path: uploadedPath })
      }
      navigate(`/sets/${savedSetId.current}`)
    } catch (submissionError) {
      setSaveError(submissionError instanceof Error ? submissionError.message : String(submissionError))
    } finally { setSaving(false) }
  }

  const recorderError = isLikelyRecorderInput(draft.recorderShareUrl) ? validateSetDraft(draft).recorderShareUrl : ''
  const numberFields = [
    ['slotMinutes', 'Slot minutes', '0.5', '0.5'],
    ['stageMinutes', 'Stage minutes', '0', '0.5'],
    ['crowdSize', 'Crowd size', '0', '1'],
  ] as const

  return <form onSubmit={saveSet} noValidate>
    <fieldset disabled={saving}><legend>Set details</legend>
      <label>Kind<select value={draft.kind} onChange={event => changeField('kind', event.target.value as SetKind)}>{(['open_mic', 'show', 'showcase', 'other'] as const).map(kind => <option key={kind} value={kind}>{kind.replaceAll('_', ' ')}</option>)}</select></label>
      <label>Performed at<input type="datetime-local" value={draft.performedAtLocal} onChange={event => changeField('performedAtLocal', event.target.value)} aria-invalid={Boolean(errors.performedAtLocal)} /></label>{errors.performedAtLocal && <p role="alert">{errors.performedAtLocal}</p>}
      {draft.listingId ? <div><label>Venue<input readOnly value={draft.venueName} /></label><button type="button" onClick={() => setDraft(current => ({ ...current, listingId: null, venueId: '', venueName: '' }))}>Change venue</button></div>
        : <label>Venue<input list="saved-venues" value={draft.venueName} onChange={event => setDraft(current => ({ ...current, venueName: event.target.value, venueId: '' }))} /><datalist id="saved-venues">{venues.map(venue => <option key={venue.id} value={venue.name} />)}</datalist></label>}
      {errors.venueName && <p role="alert">{errors.venueName}</p>}
      {numberFields.map(([field, label, minimum, step]) => <div key={field}><label>{label}<input type="number" min={minimum} step={step} value={draft[field]} onChange={event => changeField(field, event.target.value)} aria-invalid={Boolean(errors[field])} /></label>{errors[field] && <p role="alert">{errors[field]}</p>}</div>)}
      <div><span id="rating-label">Rating</span><div className="rating-buttons" role="group" aria-labelledby="rating-label">{[1, 2, 3, 4, 5].map(rating => <button type="button" key={rating} aria-label={`${rating} star${rating === 1 ? '' : 's'}`} aria-pressed={draft.rating === String(rating)} onClick={() => changeField('rating', draft.rating === String(rating) ? '' : String(rating))}>{rating} ★</button>)}<button type="button" onClick={() => changeField('rating', '')}>Clear</button></div>{errors.rating && <p role="alert">{errors.rating}</p>}</div>
      <label>Notes<textarea value={draft.notes} onChange={event => changeField('notes', event.target.value)} /></label>
      <label>Google Recorder share link<input type="url" value={draft.recorderShareUrl} onChange={event => changeField('recorderShareUrl', event.target.value)} aria-describedby="recorder-hint recorder-error" aria-invalid={Boolean(recorderError)} /></label>
      <small id="recorder-hint">In Google Recorder: hold the recording → Share → Share link</small>
      <p id="recorder-error" role={recorderError ? 'alert' : undefined}>{recorderError || errors.recorderShareUrl}</p>
      {audioPath && <p>Current audio: {audioPath}. Choose a file below to replace it.</p>}
      <label>{audioPath ? 'Replace audio' : 'Audio file (optional, up to 50 MB)'}<input type="file" accept="audio/*,.m4a" onChange={event => {
        const selectedFile = event.target.files?.[0] ?? null
        if (selectedFile && selectedFile.size > 52428800) { setFileError('Audio must be 50 MB or smaller'); setAudioFile(null) }
        else { setFileError(''); setAudioFile(selectedFile) }
      }} /></label>{fileError && <p role="alert">{fileError}</p>}
      <label>Transcript<textarea className="transcript-input" value={draft.transcript} onChange={event => changeField('transcript', event.target.value)} /></label>
      <label>Load .txt<input type="file" accept=".txt,text/plain" onChange={event => {
        const transcriptFile = event.target.files?.[0]
        if (transcriptFile) void transcriptFile.text().then(text => changeField('transcript', text)).catch((readError: unknown) => setSaveError(String(readError)))
      }} /></label>
      <button type="submit">{saving ? 'Saving…' : 'Save set'}</button>
    </fieldset>
    {saveError && <p role="alert">{saveError}</p>}
  </form>
}
