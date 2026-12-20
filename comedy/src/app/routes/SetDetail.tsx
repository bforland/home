import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AudioPlayer } from '../components/AudioPlayer'
import { KindBadge } from '../components/KindBadge'
import { BitsEditor } from '../components/BitsEditor'
import { LoadingBar } from '../components/LoadingBar'
import { deleteSet, fetchSet, getRecordingUrl } from '../lib/setsApi'
import { splitScheduler } from '../lib/autoSplit'
import { SplitStatus } from '../components/SplitStatus'
import { SegmentReview } from '../components/SegmentReview'
import { Transcription } from '../components/Transcription'
import { useClipPlayer } from '../lib/useClipPlayer'
import { forget, markStale, useCached } from '../lib/useCached'
import { goBack } from '../lib/navigation'
import { showSnackbar } from '../lib/snackbar'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { TopAppBar } from '../components/TopAppBar'
import { TransitionLink } from '../components/TransitionLink'

// Signed recording links last an hour; reuse one for most of that.
const recordingUrls = new Map<string, { url: string; at: number }>()
async function recordingUrlFor(path: string) {
  const known = recordingUrls.get(path)
  if (known && Date.now() - known.at < 45 * 60000) return known.url
  const url = await getRecordingUrl(path)
  recordingUrls.set(path, { url, at: Date.now() })
  return url
}

export function SetDetail() {
  const { setId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { data: setRow, error: loadError, refresh } = useCached(setId ? `set:${setId}` : null, () => fetchSet(setId!))
  const [recording, setRecording] = useState<{ path: string; url: string } | null>(null)
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [outlineVersion, setOutlineVersion] = useState(0)
  const reloadOutline = useCallback(() => setOutlineVersion(version => version + 1), [])
  const reloadSet = useCallback(() => { void refresh() }, [refresh])
  const clips = useClipPlayer()
  const hasTranscript = Boolean(setRow?.transcript?.trim())
  const splitError = setRow?.bits_split_error
  // Catch up on a split that never ran (the server skips unchanged sets). A failed split waits
  // for the next outline change or a Retry, so a persistent failure doesn't spend on every visit.
  useEffect(() => {
    if (setRow && hasTranscript && !splitError) splitScheduler.schedule(setRow.id, 0)
    // Once per set and transcript, not on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setRow?.id, setRow?.transcribed_at, hasTranscript])
  const audioPath = setRow?.audio_path ?? null
  useEffect(() => {
    if (!audioPath) return
    let active = true
    void recordingUrlFor(audioPath).then(url => { if (active) setRecording({ path: audioPath, url }) })
      .catch((urlError: unknown) => { if (active) setError(String(urlError)) })
    return () => { active = false }
  }, [audioPath])
  const recordingUrl = recording && recording.path === audioPath ? recording.url : ''

  async function removeSet() {
    setConfirmDelete(false)
    if (!setId) return
    setDeleting(true)
    try {
      await deleteSet(setId)
      markStale('sets')
      forget(`set:${setId}`)
      showSnackbar('Set deleted')
      goBack(navigate, '/')
    } catch (deleteError) { setError(String(deleteError)); setDeleting(false) }
  }

  if (!setRow) return <><TopAppBar back="/" title="Set" />{loadError ? <p role="alert">{loadError}</p> : <LoadingBar label="Loading the set" />}</>
  const title = setRow.listing?.title ?? setRow.venue?.name ?? 'Set'
  return <><TopAppBar back="/" title={title} headline={title} actions={<>
    <TransitionLink kind="nav-forward" className="icon-button" to={`/sets/${setRow.id}/edit`} aria-label="Edit set" title="Edit"><Icon name="edit" /></TransitionLink>
    <button type="button" className="icon-button" aria-label="Delete set" title="Delete" disabled={deleting} onClick={() => setConfirmDelete(true)}><Icon name="delete" /></button>
  </>} />
  <ConfirmDialog open={confirmDelete} title="Delete this set?" confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={() => void removeSet()}>
    <p>{setRow.audio_path ? 'Its recording, transcript and bit versions go with it.' : 'Its transcript and bit versions go with it.'} This can't be undone.</p>
  </ConfirmDialog>
  <article className="set-detail"><div className="set-detail-main"><time className="set-time" dateTime={setRow.performed_at}>{new Date(setRow.performed_at).toLocaleString()}</time>
    <BitsEditor key={outlineVersion} setId={setRow.id} autoSplit={Boolean(setRow.transcript?.trim())} />
    {setRow.transcript?.trim() && <SplitStatus setId={setRow.id} initialError={setRow.bits_split_error ?? null} onOutlineChanged={reloadOutline} />}
    <dl><dt>Venue</dt><dd>{setRow.venue?.name ?? '—'}</dd><dt>City</dt><dd>{setRow.venue?.city ?? '—'}</dd>
      <dt>Kind</dt><dd><KindBadge kind={setRow.kind} /></dd><dt>Slot minutes</dt><dd>{setRow.slot_minutes ?? '—'}</dd><dt>Stage minutes</dt><dd>{setRow.stage_minutes ?? '—'}</dd>
      <dt>Rating</dt><dd>{setRow.rating ? <span className="stars" role="img" aria-label={`${setRow.rating} out of 5`}>{[1, 2, 3, 4, 5].map(star => <Icon key={star} name="star" filled={star <= setRow.rating!} size={20} />)}</span> : '—'}</dd><dt>Crowd size</dt><dd>{setRow.crowd_size ?? '—'}</dd>
      <dt>Notes</dt><dd className="preserve-text">{setRow.notes || '—'}</dd>
      <dt>Created</dt><dd>{new Date(setRow.created_at).toLocaleString()}</dd><dt>Updated</dt><dd>{new Date(setRow.updated_at).toLocaleString()}</dd>
    </dl>
    {setRow.listing?.source_url && <p><a href={setRow.listing.source_url} target="_blank" rel="noopener noreferrer">View on DenverStandup</a></p>}
    {deleting && <p role="status">Deleting…</p>}
    {(error || loadError) && <p role="alert">{error || loadError}</p>}
    </div>
    <aside className="set-detail-side">
    {setRow.recorder_share_url && <p><a href={setRow.recorder_share_url} target="_blank" rel="noopener noreferrer">Open in Google Recorder</a></p>}
    {setRow.audio_path && <section className="recording"><h2>Recording</h2>
      <AudioPlayer audioRef={clips.audioRef} src={recordingUrl} title={title} subtitle={new Date(setRow.performed_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} />
      <Transcription key={`${setRow.id}-${setRow.transcribed_at ?? ''}`} setRow={setRow} onDone={reloadSet} /></section>}
    {setRow.transcript?.trim() && <SegmentReview key={`${outlineVersion}-${setRow.transcribed_at ?? ''}`} setId={setRow.id} transcript={setRow.transcript} highlightBitId={searchParams.get('bit')} onOutlineChanged={reloadOutline}
      words={setRow.transcript_words ?? null} playingKey={clips.playingKey}
      onPlay={recordingUrl ? (key, startMs, endMs) => void clips.play(key, recordingUrl, startMs, endMs).catch((playError: unknown) => setError(String(playError))) : undefined} />}
    </aside>
  </article></>
}
