import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react'

// Material 3's basic dialog, on <dialog>: showModal() keeps focus inside, Esc and Android's back
// gesture close it, and tapping the scrim cancels. Only for choices that can't be undone; anything
// that can be undone deletes at once with an Undo snackbar (lib/snackbar.ts) instead.
export function ConfirmDialog({ open, title, children, confirmLabel, cancelLabel = 'Cancel', destructive = false, onConfirm, onCancel }: {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const latest = useRef({ open, onCancel })
  const titleId = useId()
  const bodyId = useId()
  useEffect(() => { latest.current = { open, onCancel } })
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // The safe choice has focus, so Enter doesn't delete anything.
      cancelRef.current?.focus()
    } else if (!open && dialog.open) dialog.close()
  }, [open])
  function onScrim(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return
    const box = event.currentTarget.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onCancel()
  }
  // Esc or the back gesture closed it: tell the owner, unless the owner closed it.
  return <dialog ref={ref} className="m3-dialog" aria-labelledby={titleId} aria-describedby={children ? bodyId : undefined}
    onClose={() => { if (latest.current.open) latest.current.onCancel() }} onClick={onScrim}>
    <h2 id={titleId}>{title}</h2>
    {children && <div id={bodyId} className="m3-dialog-body">{children}</div>}
    <div className="m3-dialog-actions">
      <button ref={cancelRef} type="button" className="text-button" onClick={onCancel}>{cancelLabel}</button>
      <button type="button" className={`text-button${destructive ? ' destructive' : ''}`} onClick={onConfirm}>{confirmLabel}</button>
    </div>
  </dialog>
}
