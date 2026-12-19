import { useEffect, useState } from 'react'

// The marquee title shines once when the app opens and again after a new set is logged: the next
// time the title is on screen, or straight away if it already is.
export const CELEBRATE_EVENT = 'comedy:celebrate'

export function celebrate() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CELEBRATE_EVENT))
}

let latest = 1 // the launch shine
let shown = 0
if (typeof window !== 'undefined') window.addEventListener(CELEBRATE_EVENT, () => { latest += 1 })

/** 0 while the title should stay still; otherwise a key that restarts its shine. */
export function useShine() {
  // Decided once per mount, so a re-render mid-shine doesn't cut it short.
  const [shine, setShine] = useState(() => latest > shown ? latest : 0)
  useEffect(() => {
    shown = latest
    const again = () => { shown = latest; setShine(latest) }
    window.addEventListener(CELEBRATE_EVENT, again)
    return () => window.removeEventListener(CELEBRATE_EVENT, again)
  }, [])
  return shine
}
