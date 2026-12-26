import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { fetchRecentSets, type RecentSet, updateSet, uploadRecording } from '../lib/setsApi'
import { listPieces, matchSets, SHARE_WINDOW_DAYS, type SetMatch, type SharedPrefill, setName, whenLabel } from '../lib/shareMatch'
import { clearPendingShare } from '../lib/sharedStore'
import { startTranscriptionQuietly } from '../lib/transcribeApi'
import { forget, markStale } from '../lib/useCached'

// Offers the logged sets this share could belong to, so one tap fills in the missing pieces.
// Pieces a set already has are kept as they are.
const SUGGESTED = 3

export function ShareAttach({ share, onAttached = clearPendingShare }: { share: SharedPrefill; onAttached?: (uploadedAudio: File | null) => Promise<unknown> }) {
  const navigate = useNavigate()
  const [sets, setSets] = useState<RecentSet[] | null>(null)
  const [attaching, setAttaching] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void fetchRecentSets(new Date(), SHARE_WINDOW_DAYS).then(rows => { if (active) setSets(rows) })
      .catch((loadError: unknown) => { if (active) { setSets([]); setError(loadError instanceof Error ? loadError.message : String(loadError)) } })
    return () => { active = false }
  }, [])
  if (!sets) return null
  const now = new Date()
  const { offers, alreadyOn } = matchSets(sets, share, now)

  async function attach({ set, adds }: SetMatch<RecentSet>) {
    setAttaching(set.id)
    setError('')
    try {
      const payload: { recorder_share_url?: string; transcript?: string; audio_path?: string } = {}
      if (adds.includes('link') && share.recorderUrl) payload.recorder_share_url = share.recorderUrl
      if (adds.includes('transcript') && share.transcript) payload.transcript = share.transcript
      if (adds.includes('audio') && share.audio) payload.audio_path = await uploadRecording(set.id, share.audio, set.audio_path)
      await updateSet(set.id, payload)
      if (payload.audio_path && !set.transcript?.trim() && !payload.transcript) await startTranscriptionQuietly(set.id)
      await onAttached(payload.audio_path ? share.audio : null)
      markStale('sets')
      forget(`set:${set.id}`)
      navigate(`/sets/${set.id}`)
    } catch (attachError) {
      setError(attachError instanceof Error ? attachError.message : String(attachError))
      setAttaching('')
    }
  }

  return <section className="share-attach" aria-labelledby="share-attach-heading">
    {alreadyOn.map(({ set }) => <p key={set.id} className="panel" role="status">
      This recording is already on <Link to={`/sets/${set.id}`}>{whenLabel(set.performed_at, now)} · {setName(set)}</Link>, with everything you shared.
    </p>)}
    {offers.length > 0 && <>
      <h2 id="share-attach-heading">Add it to a set you've logged</h2>
      <ul className="share-offers">
        {(showAll ? offers : offers.slice(0, SUGGESTED)).map(match => <li key={match.set.id}>
          <button type="button" className="share-offer" disabled={Boolean(attaching)} onClick={() => void attach(match)}>
            <span className="share-offer-title">{whenLabel(match.set.performed_at, now)} · {setName(match.set)}</span>
            <span className="share-offer-meta">
              {attaching === match.set.id ? 'Adding…' : `Adds ${listPieces(match.adds)}`}
              {match.kept.length > 0 && attaching !== match.set.id && ` · keeps its ${listPieces(match.kept)}`}
            </span>
          </button>
        </li>)}
      </ul>
      {offers.length > SUGGESTED && <button type="button" className="link-button share-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
        {showAll ? 'Show fewer' : `Show ${offers.length - SUGGESTED} more from the last ${SHARE_WINDOW_DAYS / 30} months`}</button>}
      <p className="share-or">Or log it as a new set:</p>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}
