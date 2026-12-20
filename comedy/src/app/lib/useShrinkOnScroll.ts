import { useEffect, useState } from 'react'

// An extended FAB (Log set, New bit) shrinks to its icon while the page scrolls down and grows back
// on the way up, as Material 3's do. Moves under 8px and the first 56px don't count.
export function useShrinkOnScroll() {
  const [shrunk, setShrunk] = useState(false)
  useEffect(() => {
    let last = window.scrollY
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const y = window.scrollY
        if (Math.abs(y - last) < 8) return
        setShrunk(y > last && y > 56)
        last = y
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])
  return shrunk
}
