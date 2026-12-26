import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { ImportRecording } from '../components/ImportRecording'
import { ListingPicker } from '../components/ListingPicker'
import { SET_FORM_ID, SetForm, type SetFormStatus } from '../components/SetForm'
import { ShareAttach } from '../components/ShareAttach'
import { SyncStatus } from '../components/SyncStatus'
import { TopAppBar } from '../components/TopAppBar'
import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { emptySetDraft, type SetDraft } from '../lib/setForm'
import { recordingLength, stageMinutesFor } from '../lib/recordings'
import { deleteRecording, loadRecording } from '../lib/recordingStore'
import { unsupportedAudioMessage } from '../lib/recordingFile'
import { mergePrefills, type SharedPrefill } from '../lib/shareMatch'
import { classifyShare, MAX_AUDIO_BYTES, sharedSummary } from '../lib/sharedRecording'
import { addToPendingShare, clearPendingShare, loadPendingShare, type SharedItem } from '../lib/sharedStore'
import { goBack } from '../lib/navigation'

function titleFor(kind: SetKind | null) {
  if (kind === 'open_mic') return 'Log an open mic'
  if (kind && isShowKind(kind)) return 'Log a show'
  return 'Log a set'
}

async function prefillFrom(item: SharedItem): Promise<SharedPrefill> {
  const found = classifyShare(item)
  const transcript = found.transcriptFile ? await found.transcriptFile.text() : found.transcriptText
  return { audio: found.audio, audioTooLarge: found.audioTooLarge, audioUnsupported: found.audioUnsupported, transcript: transcript?.trim() || null, recorderUrl: found.recorderUrl, notes: found.notes }
}

// Reads whatever is waiting: shared to the installed app from a recorder (stored by the service
// worker) or picked with Import a recording. Items that arrived close together are joined.
async function readSharedPrefill(): Promise<SharedPrefill | null> {
  const pending = await loadPendingShare()
  if (!pending) return null
  const { earlier = [], ...latest } = pending
  return mergePrefills(await Promise.all([...earlier, latest].map(prefillFrom)))
}

// A recording made in the app (Record screen) also knows when it started and how long it ran.
interface Recorded { id: string; file: File; startedAt: Date; stageMinutes: string }

async function readRecording(id: string): Promise<{ share: SharedPrefill; recorded: Recorded } | null> {
  const loaded = await loadRecording(id)
  if (!loaded) return null
  const { recording, pieces, file } = loaded
  return {
    share: await prefillFrom({ title: '', text: '', url: '', files: [file], receivedAt: recording.startedAt }),
    recorded: { id, file, startedAt: new Date(recording.startedAt), stageMinutes: stageMinutesFor(recordingLength(recording, pieces)) },
  }
}

function applyShare(draft: SetDraft, share: SharedPrefill | null, recorded: Recorded | null): SetDraft {
  if (!share) return draft
  return {
    ...draft,
    stageMinutes: draft.stageMinutes || recorded?.stageMinutes || '',
    recorderShareUrl: share.recorderUrl ?? draft.recorderShareUrl,
    transcript: share.transcript ?? draft.transcript,
    notes: draft.notes || share.notes || '',
  }
}

// A full-screen dialog (Material 3): close on the left, Save on the right of the bar, no nav bar.
// Opened from the Sets screen's button, it grows out of the button and folds back into it.
export function LogSet() {
  const navigate = useNavigate()
  const fromButton = (useLocation().state as { from?: string } | null)?.from === 'fab'
  const [status, setStatus] = useState<SetFormStatus>({ saving: false, dirty: false })
  const onStatus = useCallback((next: SetFormStatus) => setStatus(next), [])
  const [confirmClose, setConfirmClose] = useState(false)
  const leave = () => goBack(navigate, '/', fromButton ? 'fab-close' : 'nav-back')
  const [draft, setDraft] = useState<SetDraft | null>(null)
  const [kind, setKind] = useState<SetKind | null>(null)
  const [share, setShare] = useState<SharedPrefill | null>(null)
  const [shareError, setShareError] = useState('')
  const recordingId = useSearchParams()[0].get('recording')
  const [recorded, setRecorded] = useState<Recorded | null>(null)
  // The waiting copy can go once it's on a set. A recording may be the only copy, so it's deleted
  // only if that very file was uploaded.
  async function clearShare(uploadedAudio: File | null) {
    if (!recorded) await clearPendingShare()
    else if (uploadedAudio === recorded.file) await deleteRecording(recorded.id)
  }
  useEffect(() => {
    let active = true
    const reading = recordingId ? readRecording(recordingId) : readSharedPrefill().then(found => found && { share: found, recorded: null })
    void reading.then(result => { if (active) { setShare(result?.share ?? null); setRecorded(result?.recorded ?? null) } })
      .catch((readError: unknown) => { if (active) setShareError(readError instanceof Error ? readError.message : String(readError)) })
    return () => { active = false }
  }, [recordingId])
  const summary = share ? sharedSummary({ audio: Boolean(share.audio), transcript: Boolean(share.transcript), link: Boolean(share.recorderUrl) }) : ''

  function start(nextDraft: SetDraft | null) { setDraft(nextDraft); setKind(nextDraft?.kind ?? null) }
  async function importFiles(files: File[]) {
    setShareError('')
    try { await addToPendingShare(files); setShare(await readSharedPrefill()) }
    catch (importError) { setShareError(importError instanceof Error ? importError.message : String(importError)) }
  }
  async function discard() {
    try { await clearPendingShare(); setShare(null) } catch (clearError) { setShareError(String(clearError)) }
  }

  return <section><div className="fab-morph" aria-hidden="true" />
    <TopAppBar back="/" close title={titleFor(kind)} onBack={() => { if (draft && status.dirty) setConfirmClose(true); else leave() }}
      actions={draft && <button type="submit" form={SET_FORM_ID} className="text-button" disabled={status.saving}>{status.saving ? 'Saving…' : 'Save'}</button>} />
    <ConfirmDialog open={confirmClose} title="Discard this set?" confirmLabel="Discard" cancelLabel="Keep editing"
      onCancel={() => setConfirmClose(false)} onConfirm={() => { setConfirmClose(false); leave() }} />
    {!draft && <SyncStatus />}
    {share && <div className="panel share-banner" role="status">
      <strong>{summary || 'Nothing in that could be used.'}</strong>
      {share.audioTooLarge && <p role="alert">The audio is over {MAX_AUDIO_BYTES / 1048576} MB, so it was left out. Trim or export a smaller file.</p>}
      {share.audioUnsupported && <p role="alert">{unsupportedAudioMessage(share.audioUnsupported)}</p>}
      {recorded ? <button type="button" onClick={() => void navigate('/record')}>Back to the recording</button>
        : <button type="button" onClick={() => void discard()}>Discard</button>}
    </div>}
    {shareError && <p role="alert">{shareError}</p>}
    {!draft && !share?.audio && <ImportRecording onFiles={files => void importFiles(files)} />}
    {share && !draft && <ShareAttach share={share} onAttached={clearShare} />}
    {draft ? <><button onClick={() => start(null)}>Back to listings</button><SetForm key={`${draft.listingId ?? 'manual'}-${share ? 'shared' : 'plain'}`} initialDraft={applyShare(draft, share, recorded)} onKindChange={setKind} initialAudioFile={share?.audio ?? null} onSaved={share ? clearShare : undefined} onStatus={onStatus} /></>
      : <ListingPicker onPick={start} onManual={() => start(emptySetDraft(recorded?.startedAt ?? new Date()))} />}</section>
}
