import { addTransitionType, startTransition, useLayoutEffect } from 'react'
import { useLocation, type NavigateFunction, type NavigateOptions, type To } from 'react-router-dom'

// Screen transitions (see "Screen transitions" in app.css). A navigation is tagged with how it
// should look: switching tabs fades through, opening something slides along the shared axis, and
// going up a level shrinks the screen away the way Android's back does. The Log set button opens
// its screen with a container transform (nav-fab), and closing that screen folds it back into the
// button (fab-close). Untagged updates don't animate.
export type NavKind = 'nav-tab' | 'nav-forward' | 'nav-back' | 'nav-fab' | 'fab-close'
type BackKind = 'nav-back' | 'fab-close'

export function navigateAs(navigate: NavigateFunction, to: To, kind: NavKind, options?: NavigateOptions) {
  // The router applies the new location in its own startTransition, which inherits this type.
  startTransition(() => {
    addTransitionType(kind)
    void navigate(to, options)
  })
}

// React doesn't animate updates made during popstate (going back through history), so the app
// bar's back arrow runs the view transition itself, waiting for the previous screen to commit.
let routeCommitted: (() => void) | null = null

/** Call once, in the shell: tells a pending back transition that the new screen is in place. */
export function useRouteCommitSignal() {
  const location = useLocation()
  useLayoutEffect(() => {
    routeCommitted?.()
    routeCommitted = null
  }, [location.key])
}

const hasHistory = () => ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
// Transition types (Chrome 125) let CSS tell the container transform apart from a plain back.
const hasTypes = () => typeof ViewTransition !== 'undefined' && 'types' in ViewTransition.prototype

/** The back arrow: back through the app's history, or up to `parent` when the screen was opened directly. */
export function goBack(navigate: NavigateFunction, parent: To, kind: BackKind = 'nav-back') {
  if (kind === 'fab-close' && !hasTypes()) kind = 'nav-back'
  if (!hasHistory()) {
    navigateAs(navigate, parent, kind, { replace: true })
    return
  }
  if (typeof document.startViewTransition !== 'function' || reducedMotion()) {
    void navigate(-1)
    return
  }
  const root = document.documentElement
  root.dataset.nav = kind === 'fab-close' ? 'fab-close' : 'back'
  const update = () => new Promise<void>(resolve => {
    routeCommitted = resolve
    window.setTimeout(resolve, 500) // in case nothing commits
    void navigate(-1)
  })
  const transition = hasTypes() ? document.startViewTransition({ update, types: [kind] }) : document.startViewTransition(update)
  void transition.finished.finally(() => { delete root.dataset.nav })
}
