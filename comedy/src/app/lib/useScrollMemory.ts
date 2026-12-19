import { useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// Where each history entry was scrolled to. Going back puts you where you were; a new screen
// starts at the top. The browser's own restoration runs before the routed screen has rendered,
// so it's turned off (in main.tsx) and done here instead.
const positions = new Map<string, number>()
const RETRY_MS = 1500

export function useScrollMemory() {
  const location = useLocation()
  const navigationType = useNavigationType()
  // Entries the router didn't create (the first page load, a typed URL) all share the key
  // "default", so the path is part of the key.
  const entry = `${location.key}|${location.pathname}${location.search}`
  useLayoutEffect(() => {
    const key = entry
    const target = navigationType === 'POP' ? positions.get(key) ?? 0 : navigationType === 'PUSH' ? 0 : null
    const cleanups: (() => void)[] = []
    if (target !== null) {
      window.scrollTo(0, target)
      // Not tall enough yet (data still loading): keep trying while the page grows, until the
      // person scrolls themselves.
      if (window.scrollY < target - 1 && typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(() => {
          window.scrollTo(0, target)
          if (window.scrollY >= target - 1) stopRetrying()
        })
        const stopRetrying = () => { observer.disconnect(); window.clearTimeout(timer); interactions.abort() }
        const timer = window.setTimeout(stopRetrying, RETRY_MS)
        const interactions = new AbortController()
        for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(type, stopRetrying, { passive: true, signal: interactions.signal })
        observer.observe(document.body)
        cleanups.push(stopRetrying)
      }
    }
    positions.set(key, window.scrollY)
    let frame = 0
    const remember = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => positions.set(key, window.scrollY))
    }
    window.addEventListener('scroll', remember, { passive: true })
    cleanups.push(() => { window.removeEventListener('scroll', remember); cancelAnimationFrame(frame) })
    return () => cleanups.forEach(cleanup => cleanup())
  }, [entry, navigationType])
}
