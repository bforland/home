import { useSyncExternalStore } from 'react'
import { haptic } from './haptics'

// Snackbars (Material 3): one short message at a time above the navigation bar, with at most one
// action. A new one replaces the one showing. components/Snackbar.tsx draws it.
export interface Snack {
  id: number
  text: string
  action?: { label: string; run: () => void }
  /** Runs once when the snackbar goes without its action: timed out, replaced, or the app was hidden. */
  onExpire?: () => void
  duration: number
}

const listeners = new Set<() => void>()
const emit = () => listeners.forEach(listener => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

let current: Snack | null = null
let nextId = 1
let timer = 0
let remaining = 0
let startedAt = 0

function stopTimer() {
  window.clearTimeout(timer)
  timer = 0
}

function startTimer(ms: number) {
  stopTimer()
  remaining = ms
  startedAt = Date.now()
  timer = window.setTimeout(() => dismissSnackbar(), ms)
}

/** Shows a snackbar. One with an action stays longer, within Material's 4 to 10 seconds. */
export function showSnackbar(text: string, options: { action?: Snack['action']; onExpire?: () => void; duration?: number } = {}) {
  dismissSnackbar()
  current = { id: nextId++, text, action: options.action, onExpire: options.onExpire, duration: options.duration ?? (options.action ? 6000 : 4000) }
  startTimer(current.duration)
  emit()
  return current.id
}

/** Takes the snackbar down (only that one, when `id` is given). Its onExpire runs unless its action was taken. */
export function dismissSnackbar(id?: number, acted = false) {
  if (!current || (id !== undefined && current.id !== id)) return
  const snack = current
  current = null
  stopTimer()
  emit()
  if (!acted) snack.onExpire?.()
}

export function actOnSnackbar(id: number) {
  if (current?.id !== id) return
  const action = current.action
  dismissSnackbar(id, true)
  action?.run()
}

/** Holds the countdown while the snackbar is touched, hovered or focused, so there's time to read and reach it. */
export function holdSnackbar(held: boolean) {
  if (!current) return
  if (held) {
    if (timer) { remaining -= Date.now() - startedAt; stopTimer() }
  } else if (!timer) startTimer(Math.max(remaining, 1500))
}

export const useSnackbar = () => useSyncExternalStore(subscribe, () => current)

// Leaving the app ends the snackbar, so a delete waiting on Undo isn't lost if Android closes the tab.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') dismissSnackbar() })
  window.addEventListener('pagehide', () => dismissSnackbar())
}

let hidden: ReadonlySet<string> = new Set()
const setHidden = (next: ReadonlySet<string>) => { hidden = next; emit() }

/** Row ids to leave out of lists: deletes waiting out their Undo, and finished ones until the list reloads. */
export const useHiddenRows = () => useSyncExternalStore(subscribe, () => hidden)

/**
 * Deletes with Undo instead of asking first. The rows disappear at once and `commit` runs when the
 * snackbar goes without Undo being tapped. If the delete fails, they come back with the reason.
 */
export function deleteWithUndo({ ids, text, commit, onCommitted }: { ids: string[]; text: string; commit: () => Promise<void>; onCommitted?: () => void }) {
  setHidden(new Set([...hidden, ...ids]))
  const restore = () => setHidden(new Set([...hidden].filter(id => !ids.includes(id))))
  showSnackbar(text, {
    action: { label: 'Undo', run: () => { haptic(); restore() } },
    onExpire: () => {
      void commit().then(() => onCommitted?.(), (error: unknown) => {
        restore()
        showSnackbar(`Couldn't delete: ${error instanceof Error ? error.message : String(error)}`)
      })
    },
  })
}
