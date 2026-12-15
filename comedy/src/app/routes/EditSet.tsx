import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { SetForm } from '../components/SetForm'
import type { SetRow } from '../lib/database'
import { draftFromSet } from '../lib/setForm'
import { fetchSet } from '../lib/setsApi'

export function EditSet() {
  const { setId } = useParams()
  const [setRow, setSetRow] = useState<SetRow | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setSetRow(null)
    setError('')
    if (setId) void fetchSet(setId).then(result => { if (active) setSetRow(result) })
      .catch((loadError: unknown) => { if (active) setError(String(loadError)) })
    return () => { active = false }
  }, [setId])
  if (error) return <p role="alert">{error}</p>
  if (!setRow) return <p>Loading…</p>
  return <section><h1>Edit set</h1><SetForm key={setRow.id} setId={setRow.id} audioPath={setRow.audio_path} initialDraft={draftFromSet(setRow, setRow.venue?.name ?? '')} /></section>
}
