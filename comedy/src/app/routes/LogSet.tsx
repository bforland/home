import { useEffect, useState } from 'react'
import { ListingPicker } from '../components/ListingPicker'
import { SetForm } from '../components/SetForm'
import { ShareAttach } from '../components/ShareAttach'
import { SyncStatus } from '../components/SyncStatus'
import { TopAppBar } from '../components/TopAppBar'
import type { SetKind } from '../lib/database'
import { isShowKind } from '../lib/heatmap'
import { emptySetDraft, type SetDraft } from '../lib/setForm'
import { mergePrefills, type SharedPrefill } from '../lib/shareMatch'
import { classifyShare, MAX_AUDIO_BYTES, sharedSummary } from '../lib/sharedRecording'
import { clearPendingShare, loadPendingShare, type SharedItem } from '../lib/sharedStore'

function titleFor(kind: SetKind | null) {
  if (kind === 'open_mic') return 'Log an open mic'
  if (kind && isShowKind(kind)) return 'Log a show'
  return 'Log a set'
}

async function prefillFrom(item: SharedItem): Promise<SharedPrefill> {
  const found = classifyShare(item)
  const transcript = found.transcriptFile ? await found.transcriptFile.text() : found.transcriptText
  return { audio: found.audio, audioTooLarge: found.audioTooLarge, transcript: transcript?.trim() || null, recorderUrl: found.recorderUrl, notes: found.notes }
}

// Reads whatever Recorder shared to the installed app (stored by the service worker), joining
// shares made close together.
async function readSharedPrefill(): Promise<SharedPrefill | null> {
  const pending = await loadPendingShare()
  if (!pending) return null
  const { earlier = [], ...latest } = pending
  return mergePrefills(await Promise.all([...earlier, latest].map(prefillFrom)))
}

function applyShare(draft: SetDraft, share: SharedPrefill | null): SetDraft {
  if (!share) return draft
  return {
    ...draft,
    recorderShareUrl: share.recorderUrl ?? draft.recorderShareUrl,
    transcript: share.transcript ?? draft.transcript,
    notes: draft.notes || share.notes || '',
  }
}

export function LogSet() {
  const [draft, setDraft] = useState<SetDraft | null>(null)
  const [kind, setKind] = useState<SetKind | null>(null)
  const [share, setShare] = useState<SharedPrefill | null>(null)
  const [shareError, setShareError] = useState('')
  useEffect(() => {
    let active = true
    void readSharedPrefill().then(result => { if (active) setShare(result) })
      .catch((readError: unknown) => { if (active) setShareError(readError instanceof Error ? readError.message : String(readError)) })
    return () => { active = false }
  }, [])
  const summary = share ? sharedSummary({ audio: Boolean(share.audio), transcript: Boolean(share.transcript), link: Boolean(share.recorderUrl) }) : ''

  function start(nextDraft: SetDraft | null) { setDraft(nextDraft); setKind(nextDraft?.kind ?? null) }
  async function discard() {
    try { await clearPendingShare(); setShare(null) } catch (clearError) { setShareError(String(clearError)) }
  }

  return <section><TopAppBar back="/" title={titleFor(kind)} />
    {!draft && <SyncStatus />}
    {share && <div className="panel share-banner" role="status">
      <strong>{summary || 'A shared item arrived, but nothing in it could be used.'}</strong>
      {share.audioTooLarge && <p role="alert">The shared audio is over {MAX_AUDIO_BYTES / 1048576} MB, so it was left out. Trim or export a smaller file.</p>}
      <button type="button" onClick={() => void discard()}>Discard</button>
    </div>}
    {shareError && <p role="alert">{shareError}</p>}
    {share && !draft && <ShareAttach share={share} />}
    {draft ? <><button onClick={() => start(null)}>Back to listings</button><SetForm key={`${draft.listingId ?? 'manual'}-${share ? 'shared' : 'plain'}`} initialDraft={applyShare(draft, share)} onKindChange={setKind} initialAudioFile={share?.audio ?? null} onSaved={share ? clearPendingShare : undefined} /></>
      : <ListingPicker onPick={start} onManual={() => start(emptySetDraft(new Date()))} />}</section>
}
