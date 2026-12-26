import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { KindPicker } from './KindPicker'
import type { SetKind, VenueRow } from '../lib/database'
import { draftToSetPayload, validateSetDraft, type SetDraft } from '../lib/setForm'
import { recordingStorage, unsupportedAudioMessage } from '../lib/recordingFile'
import { isLikelyRecorderInput } from '../lib/recorderLink'
import { createSet, fetchVenues, findOrCreateVenueByName, updateSet, uploadRecording } from '../lib/setsApi'
import { saveTimedTranscript, startTranscriptionQuietly } from '../lib/transcribeApi'
import { formatDuration, readTranscriptFile, type TimedTranscript } from '../lib/captions'
import { celebrate } from '../lib/celebrate'
import { goBack, navigateAs } from '../lib/navigation'
import { showSnackbar } from '../lib/snackbar'
import { forget, markStale } from '../lib/useCached'
import { haptic } from '../lib/haptics'
import { Icon } from './Icon'

/** The form's id: its Save button sits in the screen's top app bar, outside the form. */
export const SET_FORM_ID = 'set-form'
export interface SetFormStatus { saving: boolean; dirty: boolean }

interface SetFormProps {
  initialDraft: SetDraft
  setId?: string
  audioPath?: string | null
  onKindChange?: (kind: SetKind) => void
  initialAudioFile?: File | null
  /** After a save, with the audio that was uploaded, if any. */
  onSaved?: (uploadedAudio: File | null) => unknown
  /** Saving, and whether anything changed, for the bar's Save button and the close confirmation. */
  onStatus?: (status: SetFormStatus) => void
}

// Fields that live under "More details" in the quick-log layout.
const HIDDEN_WHEN_QUICK = ['performedAtLocal', 'venueName', 'slotMinutes', 'crowdSize', 'recorderShareUrl']

export function SetForm({ initialDraft, setId, audioPath, onKindChange, initialAudioFile = null, onSaved, onStatus }: SetFormProps) {
  const [draft, setDraft] = useState(initialDraft)
  const [venues, setVenues] = useState<VenueRow[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [audioFile, setAudioFile] = useState<File | null>(initialAudioFile)
  // Quick log: a set picked from the listings gets a compact form; editing and manual entry show everything.
  const quick = !setId && Boolean(initialDraft.listingId)
  const [moreOpen, setMoreOpen] = useState(Boolean(initialAudioFile || initialDraft.recorderShareUrl || initialDraft.transcript))
  const [fileError, setFileError] = useState('')
  // A caption file's transcript and word timings, kept until save. Editing the text afterwards
  // makes the timings stale, so they're only saved while the text is unchanged.
  const [timed, setTimed] = useState<TimedTranscript | null>(null)
  const savedSetId = useRef(setId)
  const navigate = useNavigate()
  const dirty = audioFile !== initialAudioFile || JSON.stringify(draft) !== JSON.stringify(initialDraft)
  useEffect(() => { onStatus?.({ saving, dirty }) }, [onStatus, saving, dirty])
  useEffect(() => {
    let active = true
    void fetchVenues().then(results => { if (active) setVenues(results) }).catch((loadError: unknown) => { if (active) setSaveError(String(loadError)) })
    return () => { active = false }
  }, [])

  function changeField<Field extends keyof SetDraft>(field: Field, value: SetDraft[Field]) {
    setDraft(current => ({ ...current, [field]: value }))
    if (field === 'kind') onKindChange?.(value as SetKind)
    setErrors(current => ({ ...current, [field]: '' }))
  }

  async function saveSet(event: FormEvent) {
    event.preventDefault()
    const validationErrors = validateSetDraft(draft)
    setErrors(validationErrors)
    if (quick && HIDDEN_WHEN_QUICK.some(field => validationErrors[field as keyof SetDraft])) setMoreOpen(true)
    if (Object.keys(validationErrors).length || fileError) return
    setSaving(true)
    setSaveError('')
    try {
      const venueId = draft.venueId || await findOrCreateVenueByName(draft.venueName)
      const payload = draftToSetPayload({ ...draft, venueId })
      const timedTranscript = timed && timed.text === draft.transcript.trim() ? timed : null
      // The timed transcript goes in before the plain update on an existing set, so the save sees
      // the text change and clears bit versions that pointed into the old transcript.
      if (savedSetId.current) {
        if (timedTranscript) await saveTimedTranscript(savedSetId.current, timedTranscript)
        await updateSet(savedSetId.current, payload)
      } else {
        savedSetId.current = await createSet(payload)
        if (timedTranscript) await saveTimedTranscript(savedSetId.current, timedTranscript)
      }
      if (audioFile) {
        const uploadedPath = await uploadRecording(savedSetId.current, audioFile, audioPath)
        await updateSet(savedSetId.current, { audio_path: uploadedPath })
        // New audio and nothing typed or shared: have Gemini write the transcript.
        if (!draft.transcript.trim()) await startTranscriptionQuietly(savedSetId.current)
      }
      await onSaved?.(audioFile)
      markStale('sets')
      forget(`set:${savedSetId.current}`)
      if (setId) { goBack(navigate, `/sets/${setId}`); return }
      // A new set replaces the log screen, so back from it goes to Sets.
      celebrate()
      showSnackbar('Set logged')
      navigateAs(navigate, `/sets/${savedSetId.current}`, 'nav-forward', { replace: true })
    } catch (submissionError) {
      setSaveError(submissionError instanceof Error ? submissionError.message : String(submissionError))
    } finally { setSaving(false) }
  }

  const performedAtField = <><label>Performed at<input type="datetime-local" value={draft.performedAtLocal} onChange={event => changeField('performedAtLocal', event.target.value)} aria-invalid={Boolean(errors.performedAtLocal)} /></label>{errors.performedAtLocal && <p role="alert">{errors.performedAtLocal}</p>}</>
  const venueField = <>{draft.listingId ? <div><label>Venue<input readOnly value={draft.venueName} /></label><button type="button" onClick={() => setDraft(current => ({ ...current, listingId: null, venueId: '', venueName: '' }))}>Change venue</button></div>
    : <label>Venue<input list="saved-venues" value={draft.venueName} onChange={event => setDraft(current => ({ ...current, venueName: event.target.value, venueId: '' }))} /><datalist id="saved-venues">{venues.map(venue => <option key={venue.id} value={venue.name} />)}</datalist></label>}
    {errors.venueName && <p role="alert">{errors.venueName}</p>}</>
  const numberField = (field: 'slotMinutes' | 'stageMinutes' | 'crowdSize', label: string, minimum: string, step: string) => <div key={field}><label>{label}<input type="number" inputMode="decimal" min={minimum} step={step} value={draft[field]} onChange={event => changeField(field, event.target.value)} aria-invalid={Boolean(errors[field])} /></label>{errors[field] && <p role="alert">{errors[field]}</p>}</div>
  const recorderError = isLikelyRecorderInput(draft.recorderShareUrl) ? validateSetDraft(draft).recorderShareUrl : ''

  return <form id={SET_FORM_ID} onSubmit={saveSet} noValidate>
    <fieldset disabled={saving}><legend>Set details</legend>
      <KindPicker value={draft.kind} onChange={kind => changeField('kind', kind)} />
      {quick ? <p className="quick-summary"><strong>{draft.venueName || 'Venue'}</strong> · {new Date(draft.performedAtLocal).toLocaleString()}</p> : <>{performedAtField}{venueField}</>}
      {numberField('stageMinutes', 'Minutes on stage', '0', '0.5')}
      <div><span id="rating-label">Rating</span><div className="rating-buttons" role="group" aria-labelledby="rating-label">{[1, 2, 3, 4, 5].map(rating => <button type="button" key={rating}
        aria-label={`${rating} star${rating === 1 ? '' : 's'}`} aria-pressed={draft.rating === String(rating)}
        onClick={() => { haptic(); changeField('rating', draft.rating === String(rating) ? '' : String(rating)) }}>
        <Icon name="star" filled={Number(draft.rating) >= rating} size={32} /></button>)}</div>
        <small className="rating-hint">{draft.rating ? 'Tap the same star again to clear it.' : 'Not rated'}</small>{errors.rating && <p role="alert">{errors.rating}</p>}</div>
      <label>Notes<textarea value={draft.notes} onChange={event => changeField('notes', event.target.value)} /></label>
      <details open={quick ? moreOpen : true} onToggle={event => { if (quick) setMoreOpen(event.currentTarget.open) }}><summary>More details</summary>
        <div className="more-details">
          {quick && <>{performedAtField}{venueField}</>}
          {numberField('slotMinutes', 'Slot minutes', '0.5', '0.5')}
          {numberField('crowdSize', 'Crowd size', '0', '1')}
          <label>Google Recorder share link<input type="url" value={draft.recorderShareUrl} onChange={event => changeField('recorderShareUrl', event.target.value)} aria-describedby="recorder-hint recorder-error" aria-invalid={Boolean(recorderError)} /></label>
          <small id="recorder-hint">In Google Recorder: hold the recording → Share → Share link</small>
          <p id="recorder-error" role={recorderError ? 'alert' : undefined}>{recorderError || errors.recorderShareUrl}</p>
          {audioPath && <p>Current audio: {audioPath}. Choose a file below to replace it.</p>}
          {audioFile && <p className="preserve-text">Selected audio: {audioFile.name} ({(audioFile.size / 1048576).toFixed(1)} MB)</p>}
          <label>{audioPath ? 'Replace audio' : 'Audio file (optional, up to 50 MB)'}<input type="file" accept="audio/*,.m4a" onChange={event => {
            const selectedFile = event.target.files?.[0] ?? null
            if (selectedFile && selectedFile.size > 52428800) { setFileError('Audio must be 50 MB or smaller'); setAudioFile(null) }
            else if (selectedFile && !recordingStorage(selectedFile.name, selectedFile.type)) { setFileError(unsupportedAudioMessage(selectedFile.name)); setAudioFile(null) }
            else { setFileError(''); setAudioFile(selectedFile) }
          }} /></label>{fileError && <p role="alert">{fileError}</p>}
          <label>Transcript<textarea className="transcript-input" value={draft.transcript} onChange={event => changeField('transcript', event.target.value)} /></label>
          <label>Load transcript (.txt, or YouTube captions: .srt, .vtt, .sbv)<input type="file" accept=".txt,.srt,.vtt,.sbv,text/plain,text/vtt,application/x-subrip" aria-describedby="transcript-file-note" onChange={event => {
            const transcriptFile = event.target.files?.[0]
            if (transcriptFile) void transcriptFile.text().then(contents => {
              const loaded = readTranscriptFile(transcriptFile.name, contents)
              changeField('transcript', loaded.text)
              setTimed(loaded.timed)
            }).catch((readError: unknown) => setSaveError(String(readError)))
          }} /></label>
          {timed && <p id="transcript-file-note" role="status">{timed.text === draft.transcript.trim()
            ? `Captions loaded: ${timed.words.length} words with timings, ${formatDuration(timed.words[0]?.[2] ?? 0)} to ${formatDuration(timed.words[timed.words.length - 1]?.[3] ?? 0)}. They're saved with the transcript.`
            : 'You edited the transcript after loading captions, so their timings won\'t be saved.'}</p>}
        </div>
      </details>
    </fieldset>
    {saveError && <p role="alert">{saveError}</p>}
  </form>
}
