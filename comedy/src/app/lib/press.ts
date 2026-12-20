// Touch feedback for the whole app, the way Android controls answer a finger: a ripple that grows
// from the touch point and a pressed state (.is-pressed) that CSS uses for the state layer and the
// corner morph. One delegated listener; see "Press feedback" in app.css for the looks.
export const PRESSABLE = [
  'button', 'summary', '[role="tab"]', '.tab-bar a', '.set-row', '.ws-item', '.listing-card', '.button-link',
  '.kind-option > span', '.pane-back', '.fab', '.icon-button', '.pressable',
].join(', ')
// On a touch screen, anything that scrolls with the page waits a beat before showing the press, so
// starting a scroll doesn't flash it; Android's tap timeout does the same. Bars that never scroll
// answer at once.
const IMMEDIATE = '.tab-bar, .top-app-bar, .fab, .m3-dialog, .snackbar, [data-press-now]'
// Inline, text-like controls get the pressed state but no ripple.
const NO_RIPPLE = '.section-time, .sentence, .segment-preview, [data-no-ripple]'
const NARROW_QUERY = '(max-width: 1023.98px)'
const TAP_TIMEOUT_MS = 80
const MIN_PRESS_MS = 225

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function startPress(event: PointerEvent) {
  if (event.button !== 0 || !(event.target instanceof Element)) return
  const host = event.target.closest<HTMLElement>(PRESSABLE)
  if (!host || host.matches(':disabled, [aria-disabled="true"]')) return
  const delayed = event.pointerType === 'touch' && !host.closest(IMMEDIATE)
  const withRipple = !host.matches(NO_RIPPLE)
  let ripple: HTMLSpanElement | null = null
  let shown = false
  let shownAt = 0

  const show = () => {
    if (shown) return
    shown = true
    shownAt = performance.now()
    host.classList.add('is-pressed')
    if (!withRipple) return
    // A nav bar tab ripples inside its pill, as Android's does.
    const surface = (matchMedia(NARROW_QUERY).matches && host.querySelector<HTMLElement>(':scope > .nav-pill')) || host
    let layer = surface.querySelector<HTMLSpanElement>(':scope > .state-layer')
    if (!layer) {
      layer = document.createElement('span')
      layer.className = 'state-layer'
      layer.setAttribute('aria-hidden', 'true')
      surface.append(layer)
    }
    const box = surface.getBoundingClientRect()
    const x = event.clientX - box.left
    const y = event.clientY - box.top
    const radius = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y))
    ripple = document.createElement('span')
    ripple.className = 'ripple'
    ripple.style.cssText = `left:${x - radius}px;top:${y - radius}px;width:${radius * 2}px;height:${radius * 2}px`
    layer.append(ripple)
    if (!reducedMotion()) ripple.animate({ transform: ['scale(0.2)', 'scale(1)'] }, { duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)', fill: 'forwards' })
  }

  const timer = delayed ? window.setTimeout(show, TAP_TIMEOUT_MS) : 0
  if (!delayed) show()
  const stop = new AbortController()
  const release = (cancelled: boolean) => {
    stop.abort()
    window.clearTimeout(timer)
    if (!shown && cancelled) return
    show()
    const done = ripple
    // Keep the press visible long enough to see, even for a quick tap.
    const wait = cancelled ? 0 : Math.max(0, MIN_PRESS_MS - (performance.now() - shownAt))
    window.setTimeout(() => {
      host.classList.remove('is-pressed')
      if (!done) return
      const fade = done.animate({ opacity: [getComputedStyle(done).opacity, '0'] }, { duration: reducedMotion() ? 0 : 300, fill: 'forwards' })
      void fade.finished.catch(() => undefined).then(() => {
        const layer = done.parentElement
        done.remove()
        if (layer && !layer.childElementCount) layer.remove()
      })
    }, wait)
  }
  window.addEventListener('pointerup', () => release(false), { signal: stop.signal })
  window.addEventListener('pointercancel', () => release(true), { signal: stop.signal })
  // A finger that starts scrolling before the tap timeout isn't a press.
  if (delayed) window.addEventListener('scroll', () => release(true), { signal: stop.signal, capture: true, once: true })
}

let installed = false
export function installPressFeedback() {
  if (installed || typeof document === 'undefined') return
  installed = true
  document.addEventListener('pointerdown', startPress, { passive: true })
  // A long press on an in-app link shouldn't open Chrome's link menu (open in new tab, copy link).
  document.addEventListener('contextmenu', event => {
    const pointerType = (event as PointerEvent).pointerType
    if (pointerType === 'touch' && event.target instanceof Element && event.target.closest('a[href^="#/"], .tab-bar a, .set-row, .ws-item')) event.preventDefault()
  })
}
