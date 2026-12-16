import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { SetRow } from '../lib/database'
import { KindBadge } from '../components/KindBadge'
import { BitsEditor } from '../components/BitsEditor'
import { deleteSet, fetchSet, getRecordingUrl } from '../lib/setsApi'
import { splitScheduler } from '../lib/autoSplit'
import { SplitStatus } from '../components/SplitStatus'
import { SegmentReview } from '../components/SegmentReview'
import { Transcription } from '../components/Transcription'
import { useClipPlayer } from '../lib/useClipPlayer'

export function SetDetail() {
  const { setId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [setRow, setSetRow] = useState<SetRow | null>(null)
  const [recordingUrl, setRecordingUrl] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [outlineVersion, setOutlineVersion] = useState(0)
  const reloadOutline = useCallback(() => setOutlineVersion(version => version + 1), [])
  const [reloadKey, setReloadKey] = useState(0)
  const reloadSet = useCallback(() => setReloadKey(key => key + 1), [])
  const clips = useClipPlayer()
  useEffect(() => {
    let active = true
    if (!reloadKey) { setSetRow(null); setRecordingUrl('') }
    setError('')
    if (setId) void fetchSet(setId).then(async result => {
      if (!active) return
      setSetRow(result)
      // Catch up on a split that never ran (the server skips unchanged sets). A failed split waits
      // for the next outline change or a Retry, so a persistent failure doesn't spend on every visit.
      if (result.transcript?.trim() && !result.bits_split_error) splitScheduler.schedule(result.id, 0)
      if (result.audio_path) {
        const signedUrl = await getRecordingUrl(result.audio_path)
        if (active) setRecordingUrl(signedUrl)
      }
    }).catch((loadError: unknown) => { if (active) setError(String(loadError)) })
    return () => { active = false }
  }, [setId, reloadKey])

  async function removeSet() {
    if (!setId || !window.confirm('Delete this set and its uploaded audio? This cannot be undone.')) return
    setDeleting(true)
    try { await deleteSet(setId); navigate('/') }
    catch (deleteError) { setError(String(deleteError)); setDeleting(false) }
  }

  if (!setRow) return <p role={error ? 'alert' : 'status'}>{error || 'Loading…'}</p>
  return <article className="set-detail"><div className="set-detail-main"><h1>{setRow.listing?.title ?? setRow.venue?.name ?? 'Set'}</h1><time dateTime={setRow.performed_at}>{new Date(setRow.performed_at).toLocaleString()}</time>
    <BitsEditor key={outlineVersion} setId={setRow.id} autoSplit={Boolean(setRow.transcript?.trim())} />
    {setRow.transcript?.trim() && <SplitStatus setId={setRow.id} initialError={setRow.bits_split_error ?? null} onOutlineChanged={reloadOutline} />}
    <dl><dt>Venue</dt><dd>{setRow.venue?.name ?? '—'}</dd><dt>City</dt><dd>{setRow.venue?.city ?? '—'}</dd>
      <dt>Kind</dt><dd><KindBadge kind={setRow.kind} /></dd><dt>Slot minutes</dt><dd>{setRow.slot_minutes ?? '—'}</dd><dt>Stage minutes</dt><dd>{setRow.stage_minutes ?? '—'}</dd>
      <dt>Rating</dt><dd>{setRow.rating ? `${'★'.repeat(setRow.rating)} (${setRow.rating}/5)` : '—'}</dd><dt>Crowd size</dt><dd>{setRow.crowd_size ?? '—'}</dd>
      <dt>Notes</dt><dd className="preserve-text">{setRow.notes || '—'}</dd>
      <dt>Created</dt><dd>{new Date(setRow.created_at).toLocaleString()}</dd><dt>Updated</dt><dd>{new Date(setRow.updated_at).toLocaleString()}</dd>
    </dl>
    {setRow.listing?.source_url && <p><a href={setRow.listing.source_url} target="_blank" rel="noopener noreferrer">View on DenverStandup</a></p>}
    <div className="actions"><Link to={`/sets/${setRow.id}/edit`}>Edit</Link><button disabled={deleting} onClick={() => void removeSet()}>{deleting ? 'Deleting…' : 'Delete'}</button></div>
    {error && <p role="alert">{error}</p>}
    </div>
    <aside className="set-detail-side">
    {setRow.recorder_share_url && <p><a href={setRow.recorder_share_url} target="_blank" rel="noopener noreferrer">Open in Google Recorder</a></p>}
    {setRow.audio_path && <section className="recording"><h2>Recording</h2>
      <audio ref={clips.audioRef} controls src={recordingUrl || undefined} preload="metadata">Your browser does not support audio playback.</audio>
      <Transcription key={`${setRow.id}-${setRow.transcribed_at ?? ''}`} setRow={setRow} onDone={reloadSet} /></section>}
    {setRow.transcript?.trim() && <SegmentReview key={`${outlineVersion}-${setRow.transcribed_at ?? ''}`} setId={setRow.id} transcript={setRow.transcript} highlightBitId={searchParams.get('bit')} onOutlineChanged={reloadOutline}
      words={setRow.transcript_words ?? null} playingKey={clips.playingKey}
      onPlay={recordingUrl ? (key, startMs, endMs) => void clips.play(key, recordingUrl, startMs, endMs).catch((playError: unknown) => setError(String(playError))) : undefined} />}
    </aside>
  </article>
}
