import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { actOnSnackbar, holdSnackbar, useSnackbar, type Snack } from '../lib/snackbar'

// The one place snackbars show, above the navigation bar. The Sets screen's button rises out of the
// way while one is up (--snackbar-space in app.css).
export function SnackbarHost() {
  const snack = useSnackbar()
  const [shown, setShown] = useState<Snack | null>(null)
  const [leaving, setLeaving] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (snack) { setShown(snack); setLeaving(false); return }
    setLeaving(true)
    const timeout = window.setTimeout(() => { setShown(null); setLeaving(false) }, 150)
    return () => window.clearTimeout(timeout)
  }, [snack])
  useLayoutEffect(() => {
    const root = document.documentElement
    if (snack && ref.current) root.style.setProperty('--snackbar-space', `${ref.current.offsetHeight + 8}px`)
    else root.style.removeProperty('--snackbar-space')
  }, [snack, shown])
  return <div className="snackbar-region" role="status" aria-live="polite">
    {shown && <div key={shown.id} ref={ref} className={`snackbar${leaving ? ' leaving' : ''}`}
      onPointerEnter={() => holdSnackbar(true)} onPointerLeave={() => holdSnackbar(false)}
      onFocus={() => holdSnackbar(true)} onBlur={() => holdSnackbar(false)}>
      <span className="snackbar-text">{shown.text}</span>
      {shown.action && <button type="button" className="snackbar-action" data-press-now onClick={() => actOnSnackbar(shown.id)}>{shown.action.label}</button>}
    </div>}
  </div>
}
