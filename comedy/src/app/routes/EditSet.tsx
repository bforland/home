import { useParams } from 'react-router-dom'
import { LoadingBar } from '../components/LoadingBar'
import { SetForm } from '../components/SetForm'
import { TopAppBar } from '../components/TopAppBar'
import { draftFromSet } from '../lib/setForm'
import { fetchSet } from '../lib/setsApi'
import { useCached } from '../lib/useCached'

export function EditSet() {
  const { setId } = useParams()
  // The set page usually just loaded this set, so the form opens at once.
  const { data: setRow, error } = useCached(setId ? `set:${setId}` : null, () => fetchSet(setId!))
  if (!setRow) return <section><TopAppBar back={setId ? `/sets/${setId}` : '/'} title="Edit set" />{error ? <p role="alert">{error}</p> : <LoadingBar label="Loading the set" />}</section>
  return <section><TopAppBar back={`/sets/${setRow.id}`} title="Edit set" /><SetForm key={setRow.id} setId={setRow.id} audioPath={setRow.audio_path} initialDraft={draftFromSet(setRow, setRow.venue?.name ?? '')} /></section>
}
