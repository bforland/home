import { useCallback, useEffect, useRef, useState } from 'react'
import { describeLoadError } from './loadError'

// Each screen's last result, kept for the session. Going back to a screen renders it at once, the
// way a native app keeps the previous screen alive, and refreshes behind it when it's older than
// a minute. A quick round trip (open a set, come back) keeps it as it was, extra pages included.
interface Entry { value: unknown; at: number }
const cache = new Map<string, Entry>()

export const FRESH_MS = 60_000

// After a save or delete: the next visit still renders at once, then fetches fresh data.
export function markStale(...keys: string[]) {
  for (const key of keys) {
    for (const [cached, entry] of cache) if (cached === key || cached.startsWith(`${key}:`)) entry.at = 0
  }
}

export function readCache<T>(key: string): T | undefined {
  return cache.get(key)?.value as T | undefined
}

export function writeCache<T>(key: string, value: T) {
  cache.set(key, { value, at: Date.now() })
}

// Drop a result outright, so the next visit loads fresh instead of showing what was there.
export function forget(key: string) { cache.delete(key) }

export function clearCache() { cache.clear() }

export function useCached<T>(key: string | null, load: () => Promise<T>, maxAgeMs = FRESH_MS) {
  const loadRef = useRef(load)
  loadRef.current = load
  const [state, setState] = useState<{ key: string | null; data: T | undefined; error: string }>(() => ({ key, data: key ? readCache<T>(key) : undefined, error: '' }))
  // A new key (another set, another bit) shows that key's cached result straight away, if any.
  const current = state.key === key ? state : { key, data: key ? readCache<T>(key) : undefined, error: '' }

  const refresh = useCallback(async () => {
    if (!key) return
    try {
      const fresh = await loadRef.current()
      writeCache(key, fresh)
      setState(previous => previous.key === key || previous.key === null ? { key, data: fresh, error: '' } : previous)
    } catch (loadError) {
      setState(previous => ({ key, data: previous.key === key ? previous.data : readCache<T>(key), error: describeLoadError(loadError) }))
    }
  }, [key])

  useEffect(() => {
    if (!key) return
    setState(previous => previous.key === key ? previous : { key, data: readCache<T>(key), error: '' })
    const entry = cache.get(key)
    if (entry && Date.now() - entry.at < maxAgeMs) return
    let active = true
    void loadRef.current().then(fresh => {
      writeCache(key, fresh)
      if (active) setState({ key, data: fresh, error: '' })
    }).catch((loadError: unknown) => {
      if (active) setState(previous => ({ key, data: previous.key === key ? previous.data : undefined, error: describeLoadError(loadError) }))
    })
    return () => { active = false }
  }, [key, maxAgeMs])

  // Replace the data in place: after Load more, or an optimistic change.
  const update = useCallback((next: T | ((previous: T | undefined) => T)) => {
    if (!key) return
    setState(previous => {
      const base = previous.key === key ? previous.data : readCache<T>(key)
      const value = typeof next === 'function' ? (next as (previous: T | undefined) => T)(base) : next
      cache.set(key, { value, at: cache.get(key)?.at ?? Date.now() })
      return { key, data: value, error: previous.key === key ? previous.error : '' }
    })
  }, [key])

  return { data: current.data, error: current.error, loading: current.data === undefined && !current.error, refresh, update }
}
