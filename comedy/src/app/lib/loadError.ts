// Turns a failed load into something a person can act on, instead of "TypeError: Failed to fetch".
export function describeLoadError(error: unknown, online = typeof navigator === 'undefined' ? true : navigator.onLine) {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error !== null && 'message' in error ? String((error as { message: unknown }).message) : String(error)
  if (!online || /failed to fetch|networkerror|load failed|network request failed/i.test(message)) return "You're offline. Reconnect to load your data."
  return message
}
