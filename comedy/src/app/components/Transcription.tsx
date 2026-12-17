import { useEffect, useState } from 'react'
import type { SetRow } from '../lib/database'
import { checkTranscription, startTranscription } from '../lib/transcribeApi'

const POLL_MS = 5000

// Transcribing the set's audio with Gemini: start it, watch it, or replace a pasted transcript
// with one that has timings.
export function Transcription({ setRow, onDone }: { setRow: SetRow; onDone: () => void }) {
  const [status, setStatus] = useState(setRow.transcribe_status ?? null)
  const [error, setError] = useState(setRow.transcribe_error ?? '')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    if (status !== 'running') return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const outcome = await checkTranscription(setRow.id)
        if (!active) return
        if (outcome.status === 'done') { setStatus(null); onDone(); return }
        if (outcome.status === 'failed') { setStatus('failed'); setError(outcome.error ?? 'Transcription failed'); return }
      } catch (checkError) {
        if (!active) return
        setError(checkError instanceof Error ? checkError.message : String(checkError))
      }
      timer = setTimeout(() => void tick(), POLL_MS)
    }
    timer = setTimeout(() => void tick(), 1000)
    return () => { active = false; clearTimeout(timer) }
  }, [status, setRow.id, onDone])

  async function begin(replace: boolean) {
    setStarting(true)
    setError('')
    setConfirmReplace(false)
    try { const outcome = await startTranscription(setRow.id, replace); setStatus(outcome.status === 'running' ? 'running' : null) }
    catch (startError) { setStatus('failed'); setError(startError instanceof Error ? startError.message : String(startError)) }
    finally { setStarting(false) }
  }

  if (!setRow.audio_path) return null
  const hasTranscript = Boolean(setRow.transcript?.trim())
  const hasTimings = Boolean(setRow.transcript_words?.length)

  if (starting || status === 'running') return <p className="transcribe-status" role="status">
    <span className="spinner" aria-hidden="true" /> <span className="thinking">Transcribing the recording with Gemini…</span> This usually takes a minute or two; you can leave this page.
  </p>
  if (status === 'failed') return <div className="transcribe-status" role="alert">
    <p>Transcription didn't work: {error || 'unknown error'}</p>
    <button type="button" onClick={() => void begin(hasTranscript)}>Try again</button>
  </div>
  if (!hasTranscript) return <div className="transcribe-status">
    <button type="button" onClick={() => void begin(false)}>Transcribe the recording</button>
  </div>
  if (hasTimings) return null
  return <div className="transcribe-status">
    {confirmReplace
      ? <><p>This replaces the transcript with Gemini's, word for word, so each bit can be played. The bit split for this set starts over, including any corrections you made here.</p>
        <div className="actions"><button type="button" onClick={() => void begin(true)}>Replace it</button><button type="button" className="link-button" onClick={() => setConfirmReplace(false)}>Keep this one</button></div></>
      : <button type="button" className="link-button" onClick={() => setConfirmReplace(true)}>Transcribe again with Gemini to play each bit</button>}
  </div>
}
