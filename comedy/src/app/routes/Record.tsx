import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { drawLevels, RecordingStage } from '../components/RecordingStage'
import { TopAppBar } from '../components/TopAppBar'
import { canRecord, microphoneError, startRecording, type ActiveRecording } from '../lib/recorder'
import { describeGaps, formatElapsed, recordingLength, recordingWarnings, type RecorderState } from '../lib/recordings'
import { deleteRecording, listRecordings, loadRecording, markSaved, type StoredRecording } from '../lib/recordingStore'
import { MAX_AUDIO_BYTES } from '../lib/sharedRecording'
import { saveToChosenFolder, saveToPhone } from '../lib/saveToPhone'

const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error)
const START: RecorderState = { elapsedMs: 0, lastGapMs: null, silent: false, mayLock: false, storageFailing: false }

// One recording waiting to go on a set: listen back, save the file, add it to a set, or delete it.
function RecordingCard({ stored: { recording, pieces }, onChanged }: { stored: StoredRecording; onChanged: () => void }) {
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { id } = recording
  useEffect(() => {
    let active = true
    let objectUrl = ''
    void loadRecording(id).then(loaded => {
      if (!active || !loaded) return
      objectUrl = URL.createObjectURL(loaded.file)
      setFile(loaded.file)
      setUrl(objectUrl)
    }).catch((loadError: unknown) => { if (active) setError(messageOf(loadError)) })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [id])
  const length = recordingLength(recording, pieces)
  const tooBig = Boolean(file && file.size > MAX_AUDIO_BYTES)
  const gaps = describeGaps(recording.gaps, length)

  async function save() {
    if (!file) return
    setSaving(true)
    setError('')
    try {
      const where = await saveToPhone(file)
      if (where) { await markSaved(id, where); onChanged() }
    } catch (saveError) { setError(messageOf(saveError)) }
    finally { setSaving(false) }
  }
  async function remove() {
    setConfirming(false)
    try { await deleteRecording(id); onChanged() } catch (deleteError) { setError(messageOf(deleteError)) }
  }

  return <li className="panel recording-card">
    <h3>{new Date(recording.startedAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {formatElapsed(length)}</h3>
    {recording.stoppedAt === null && <p>The app closed while this was recording. Everything up to then is here.</p>}
    {gaps && <p className="recording-gaps">{gaps}</p>}
    {tooBig && <p className="recording-gaps">This is over {MAX_AUDIO_BYTES / 1048576} MB, too big to add to a set. Save it to your phone instead.</p>}
    <audio controls src={url || undefined} preload="metadata" aria-label="Listen to the recording" />
    <div className="actions">
      <button type="button" className="primary" disabled={!file || tooBig} onClick={() => void navigate(`/log?recording=${id}`)}>Add to a set</button>
      <button type="button" disabled={!file || saving} onClick={() => void save()}>{recording.savedTo ? 'Save again' : 'Save to phone'}</button>
      <button type="button" className="text-button destructive" onClick={() => setConfirming(true)}>Delete</button>
    </div>
    <small>{recording.savedTo ? `Saved to ${recording.savedTo}.` : 'Save it to your phone first if you want your own copy. Adding it to a set uploads it and clears it from this list.'}</small>
    {error && <p role="alert">{error}</p>}
    <ConfirmDialog open={confirming} title="Delete this recording?" confirmLabel="Delete" destructive onCancel={() => setConfirming(false)} onConfirm={() => void remove()}>
      {recording.savedTo ? 'The file you saved is kept.' : "It hasn't been saved to your phone or added to a set, so it will be gone for good."}
    </ConfirmDialog>
  </li>
}

// Recording a set in the app. This screen sits outside sign-in, so a venue with no signal can't
// get between someone and the Record button.
export function Record() {
  const [recordings, setRecordings] = useState<StoredRecording[]>([])
  const [phase, setPhase] = useState<'ready' | 'starting' | 'recording' | 'stopping'>('ready')
  const [state, setState] = useState(START)
  const [message, setMessage] = useState('')
  const active = useRef<ActiveRecording | null>(null)
  const mounted = useRef(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const levels = useRef<number[]>([])

  const refresh = useCallback(() => {
    void listRecordings().then(found => { if (mounted.current) setRecordings(found) })
      .catch((loadError: unknown) => { if (mounted.current) setMessage(messageOf(loadError)) })
  }, [])
  useEffect(() => {
    mounted.current = true
    refresh()
    return () => { mounted.current = false; active.current?.stop() }
  }, [refresh])

  async function finish(id: string, note?: string) {
    active.current = null
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    if (note && mounted.current) setMessage(note)
    try {
      const loaded = await loadRecording(id)
      const where = loaded && await saveToChosenFolder(loaded.file)
      if (where) await markSaved(id, where)
    } catch (saveError) { console.warn('Could not save the recording to the phone', saveError) }
    if (mounted.current) { setPhase('ready'); refresh() }
  }

  async function start() {
    setPhase('starting')
    setMessage('')
    setState(START)
    levels.current = []
    try {
      const recording = await startRecording({
        onTick: (level, next) => {
          levels.current.push(level)
          if (canvas.current) drawLevels(canvas.current, levels.current)
          setState(next)
        },
        onStopped: (id, note) => void finish(id, note),
      })
      if (!mounted.current) { recording.stop(); return }
      active.current = recording
      setPhase('recording')
      void document.documentElement.requestFullscreen?.().catch(() => undefined)
    } catch (startError) {
      if (mounted.current) { setMessage(microphoneError(startError)); setPhase('ready') }
    }
  }

  if (phase === 'recording' || phase === 'stopping') return <RecordingStage elapsedMs={state.elapsedMs} warnings={recordingWarnings(state)} stopping={phase === 'stopping'} canvasRef={canvas}
    onStop={() => { setPhase('stopping'); active.current?.stop() }} />

  return <div className="tracker" data-full-screen><main><section className="record">
    <TopAppBar back="/" close title="Record a set" />
    {message && <p role="alert" className="panel record-message">{message}</p>}
    {canRecord() ? <>
      <button type="button" className="record-start" aria-label="Start recording" disabled={phase === 'starting'} onClick={() => void start()}><Icon name="mic" filled size={56} /></button>
      <p className="record-advice">Leave your phone unlocked with this screen showing. If you lock it or switch apps, the recording stops and is saved. Airplane mode keeps calls from interrupting.</p>
    </> : <p role="alert">This browser can't record. Use your phone's own recorder and import the file from Log.</p>}
    {recordings.length > 0 && <>
      <h2>Not on a set yet</h2>
      <ul className="recording-list">{recordings.map(stored => <RecordingCard key={stored.recording.id} stored={stored} onChanged={refresh} />)}</ul>
    </>}
  </section></main></div>
}
