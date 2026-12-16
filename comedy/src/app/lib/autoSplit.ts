import { requireSupabase } from './supabase'

// Splitting a set's transcript into bit versions runs on its own: shortly after the outline stops
// changing, after a set with a transcript is saved, and when the page is left with a split pending.
// The server skips sets whose transcript and outline haven't changed, so extra calls cost nothing.

export const SPLIT_DELAY_MS = 30000

export type SplitOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'split'; versions: number; needs_review: number; added_to_outline: number; not_found: number }

type Runner = (setId: string) => Promise<SplitOutcome>
type Listener = (setId: string, state: 'running' | 'done' | 'failed', detail: SplitOutcome | string) => void

export async function invokeSplit(setId: string, force = false): Promise<SplitOutcome> {
  const { data, error } = await requireSupabase().functions.invoke('split-set', { body: { set_id: setId, force } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? error.message)
  }
  return data as SplitOutcome
}

export function createSplitScheduler(run: Runner = invokeSplit, delay = SPLIT_DELAY_MS) {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const inFlight = new Set<string>()
  const again = new Set<string>()
  const listeners = new Set<Listener>()
  const emit: Listener = (...args) => listeners.forEach(listener => listener(...args))

  async function start(setId: string) {
    if (inFlight.has(setId)) { again.add(setId); return }
    inFlight.add(setId)
    emit(setId, 'running', '')
    try {
      emit(setId, 'done', await run(setId))
    } catch (error) {
      emit(setId, 'failed', error instanceof Error ? error.message : String(error))
    } finally {
      inFlight.delete(setId)
      if (again.delete(setId)) void start(setId)
    }
  }

  return {
    schedule(setId: string, wait = delay) {
      clearTimeout(timers.get(setId))
      if (wait <= 0) { timers.delete(setId); void start(setId); return }
      timers.set(setId, setTimeout(() => { timers.delete(setId); void start(setId) }, wait))
    },
    flush(setId?: string) {
      for (const [id, timer] of [...timers]) {
        if (setId && id !== setId) continue
        clearTimeout(timer)
        timers.delete(id)
        void start(id)
      }
    },
    isPending: (setId: string) => timers.has(setId) || inFlight.has(setId),
    subscribe(listener: Listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
  }
}

export const splitScheduler = createSplitScheduler()

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => splitScheduler.flush())
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') splitScheduler.flush() })
}
