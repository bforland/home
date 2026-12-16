// Word timings from Gemini: [startChar, endChar, startMs, endMs] into the set's transcript.
export type WordTiming = [number, number, number, number]

export interface ClipTime { startMs: number; endMs: number; durationMs: number }

// The audio time a stretch of the transcript covers, from its first word to its last.
export function rangeTime(words: WordTiming[] | null | undefined, start: number, end: number): ClipTime | null {
  if (!words?.length) return null
  const inside = words.filter(([wordStart, wordEnd]) => wordEnd > start && wordStart < end)
  if (!inside.length) return null
  const startMs = inside[0][2]
  const endMs = Math.max(startMs, inside[inside.length - 1][3])
  return { startMs, endMs, durationMs: endMs - startMs }
}

// A version can be several stretches; it plays from the first to the last, and its length is
// the sum of the stretches.
export function spansTime(words: WordTiming[] | null | undefined, spans: [number, number][] | null | undefined): ClipTime | null {
  const times = (spans ?? []).map(([start, end]) => rangeTime(words, start, end)).filter((time): time is ClipTime => Boolean(time))
  if (!times.length) return null
  return {
    startMs: Math.min(...times.map(time => time.startMs)),
    endMs: Math.max(...times.map(time => time.endMs)),
    durationMs: times.reduce((total, time) => total + time.durationMs, 0),
  }
}

// The sections (split at blank lines, i.e. pauses) within a stretch of the transcript.
export function sectionsIn(text: string, start: number, end: number) {
  const sections: { start: number; end: number }[] = []
  const pattern = /\n\s*\n/g
  pattern.lastIndex = start
  let from = start
  for (let match = pattern.exec(text); match && match.index < end; match = pattern.exec(text)) {
    sections.push({ start: from, end: match.index })
    from = match.index + match[0].length
  }
  sections.push({ start: from, end })
  return sections.filter(section => text.slice(section.start, section.end).trim())
}

// 2:05, or 1:02:05 past an hour.
export function formatClock(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

export interface VersionTime { version_id: string; bit_id: string; performed_at: string; duration_ms: number }

// The length to show for a bit: its starred version's, or else its most recent timed telling's.
export function bitLength(times: VersionTime[], bitId: string, starredVersionId: string | null | undefined) {
  const own = times.filter(time => time.bit_id === bitId)
  const starred = starredVersionId ? own.find(time => time.version_id === starredVersionId) : undefined
  if (starred) return { ms: starred.duration_ms, starred: true }
  const latest = own.reduce<VersionTime | null>((best, time) => (!best || time.performed_at > best.performed_at ? time : best), null)
  return latest ? { ms: latest.duration_ms, starred: false } : null
}
