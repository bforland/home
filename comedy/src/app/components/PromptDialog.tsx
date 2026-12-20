import { useEffect, useId, useRef, useState, type FormEvent, type MouseEvent } from 'react'

// A Material 3 dialog that asks for one line of text, like Files' "New folder". It opens with the
// field focused, so the keyboard comes up; Enter submits; Esc, the back gesture or the scrim cancel.
// While onSubmit runs the confirm button waits, and a failure shows under the field.
export function PromptDialog({ open, title, label, confirmLabel, busyLabel, maxLength, onSubmit, onCancel }: {
  open: boolean
  title: string
  label: string
  confirmLabel: string
  busyLabel?: string
  maxLength?: number
  onSubmit: (value: string) => Promise<void>
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const latest = useRef({ open, onCancel })
  const titleId = useId()
  useEffect(() => { latest.current = { open, onCancel } })
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setValue('')
      setError('')
      // showModal() focuses the first focusable thing in the dialog: the field.
      dialog.showModal()
    } else if (!open && dialog.open) dialog.close()
  }, [open])
  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = value.trim()
    if (!text || busy) return
    setBusy(true)
    setError('')
    try { await onSubmit(text) }
    catch (submitError) { setError(submitError instanceof Error ? submitError.message : String(submitError)) }
    finally { setBusy(false) }
  }
  function onScrim(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget || busy) return
    const box = event.currentTarget.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onCancel()
  }
  return <dialog ref={ref} className="m3-dialog" aria-labelledby={titleId}
    onClose={() => { if (latest.current.open) latest.current.onCancel() }} onClick={onScrim}>
    <form className="m3-dialog-form" onSubmit={event => void submit(event)} noValidate>
      <h2 id={titleId}>{title}</h2>
      <label>{label}<input value={value} maxLength={maxLength} enterKeyHint="done" autoComplete="off" aria-invalid={error ? true : undefined}
        onChange={event => setValue(event.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="m3-dialog-actions">
        <button type="button" className="text-button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="text-button" disabled={!value.trim() || busy}>{busy ? busyLabel ?? confirmLabel : confirmLabel}</button>
      </div>
    </form>
  </dialog>
}
