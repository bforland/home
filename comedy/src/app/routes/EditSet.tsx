import { useCallback, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { LoadingBar } from '../components/LoadingBar'
import { SET_FORM_ID, SetForm, type SetFormStatus } from '../components/SetForm'
import { TopAppBar } from '../components/TopAppBar'
import { goBack } from '../lib/navigation'
import { draftFromSet } from '../lib/setForm'
import { fetchSet } from '../lib/setsApi'
import { useCached } from '../lib/useCached'

// A full-screen dialog like Log a set: close, the title, and Save in the bar.
export function EditSet() {
  const { setId } = useParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState<SetFormStatus>({ saving: false, dirty: false })
  const onStatus = useCallback((next: SetFormStatus) => setStatus(next), [])
  const [confirmClose, setConfirmClose] = useState(false)
  const parent = setId ? `/sets/${setId}` : '/'
  // The set page usually just loaded this set, so the form opens at once.
  const { data: setRow, error } = useCached(setId ? `set:${setId}` : null, () => fetchSet(setId!))
  const bar = <TopAppBar back={parent} close title="Edit set" onBack={() => { if (status.dirty) setConfirmClose(true); else goBack(navigate, parent) }}
    actions={setRow && <button type="submit" form={SET_FORM_ID} className="text-button" disabled={status.saving}>{status.saving ? 'Saving…' : 'Save'}</button>} />
  if (!setRow) return <section>{bar}{error ? <p role="alert">{error}</p> : <LoadingBar label="Loading the set" />}</section>
  return <section>{bar}
    <ConfirmDialog open={confirmClose} title="Discard your changes?" confirmLabel="Discard" cancelLabel="Keep editing"
      onCancel={() => setConfirmClose(false)} onConfirm={() => { setConfirmClose(false); goBack(navigate, parent) }} />
    <SetForm key={setRow.id} setId={setRow.id} audioPath={setRow.audio_path} initialDraft={draftFromSet(setRow, setRow.venue?.name ?? '')} onStatus={onStatus} /></section>
}
