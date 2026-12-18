// A set's transcript as consecutive stretches ("segments"), each either a bit or not a bit.
// Corrections are pure edits on this list; versionsFromSegments turns it back into bit versions.

export interface Segment { start: number; end: number; bitId: string | null }
export interface SpanVersion { id?: string; bit_id: string; spans: [number, number][] | null; needs_review?: boolean }

const isBlank = (text: string, segment: Segment) => !text.slice(segment.start, segment.end).trim()

// Merge neighbours with the same bit and fold whitespace-only stretches into the one before.
// Unlabelled neighbours stay apart: they were split on purpose, and only Merge joins them.
export function normalize(text: string, segments: Segment[]): Segment[] {
  const out: Segment[] = []
  for (const segment of segments) {
    if (segment.end <= segment.start) continue
    const last = out[out.length - 1]
    if (last && ((last.bitId !== null && last.bitId === segment.bitId) || isBlank(text, segment))) { last.end = segment.end; continue }
    if (last && isBlank(text, last)) { out[out.length - 1] = { ...segment, start: last.start }; continue }
    out.push({ ...segment })
  }
  return out
}

// Lay every version's spans over the transcript and fill the gaps with "not a bit", split at the
// saved breaks between unlabelled stretches.
export function segmentsFromVersions(text: string, versions: SpanVersion[], breaks: number[] = []): Segment[] {
  const spans = versions.flatMap(version => (version.spans ?? []).map(([start, end]) => ({
    start: Math.max(0, Math.min(start, text.length)), end: Math.max(0, Math.min(end, text.length)), bitId: version.bit_id,
  }))).filter(span => span.end > span.start).sort((left, right) => left.start - right.start)
  const segments: Segment[] = []
  let cursor = 0
  for (const span of spans) {
    if (span.start < cursor) { if (span.end > cursor) segments.push({ ...span, start: cursor }); cursor = Math.max(cursor, span.end); continue }
    if (span.start > cursor) segments.push({ start: cursor, end: span.start, bitId: null })
    segments.push(span)
    cursor = span.end
  }
  if (cursor < text.length) segments.push({ start: cursor, end: text.length, bitId: null })
  const cuts = [...new Set(breaks)].sort((left, right) => left - right)
  const split = segments.flatMap(segment => {
    if (segment.bitId !== null) return [segment]
    const inside = cuts.filter(offset => offset > segment.start && offset < segment.end)
    const edges = [segment.start, ...inside, segment.end]
    return edges.slice(0, -1).map((start, index) => ({ start, end: edges[index + 1], bitId: null }))
  })
  return normalize(text, split)
}

// The breaks to save: where one unlabelled stretch ends and another begins.
export function breaksOf(segments: Segment[]): number[] {
  return segments.filter((segment, index) => index > 0 && segment.bitId === null && segments[index - 1].bitId === null).map(segment => segment.start)
}

// Offsets where a sentence (or a line) starts strictly inside [start, end).
export function sentenceStarts(text: string, start: number, end: number): number[] {
  const starts: number[] = []
  const pattern = /([.!?…]+["”’)\]]*\s+|\n\s*)/g
  pattern.lastIndex = start
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text)) && match.index < end) {
    const offset = match.index + match[0].length
    if (offset > start && offset < end) starts.push(offset)
  }
  return starts
}

export function sentencesOf(text: string, segment: Segment): { start: number; end: number }[] {
  const starts = [segment.start, ...sentenceStarts(text, segment.start, segment.end)]
  return starts.map((start, index) => ({ start, end: starts[index + 1] ?? segment.end }))
}

// Move the boundary after segments[index] one sentence earlier (-1) or later (+1). Neither side
// may become empty. Returns the same list when it can't move.
export function nudge(text: string, segments: Segment[], index: number, direction: -1 | 1): Segment[] {
  const upper = segments[index]
  const lower = segments[index + 1]
  if (!upper || !lower) return segments
  const boundary = upper.end
  let next: number | undefined
  if (direction < 0) next = sentenceStarts(text, upper.start, boundary).pop()
  else next = sentenceStarts(text, boundary, lower.end)[0]
  if (next === undefined) return segments
  const moved = segments.map(segment => ({ ...segment }))
  moved[index].end = next
  moved[index + 1].start = next
  return normalize(text, moved)
}

export function splitAt(_text: string, segments: Segment[], index: number, offset: number): Segment[] {
  const target = segments[index]
  if (!target || offset <= target.start || offset >= target.end) return segments
  const next = segments.map(segment => ({ ...segment }))
  next.splice(index, 1, { ...target, end: offset }, { start: offset, end: target.end, bitId: null })
  // Splitting a stretch that isn't a bit gives two "not a bit" stretches; keep them apart until one is assigned.
  return next
}

export function mergeWithNext(text: string, segments: Segment[], index: number): Segment[] {
  const upper = segments[index]
  const lower = segments[index + 1]
  if (!upper || !lower) return segments
  const next = segments.map(segment => ({ ...segment }))
  next.splice(index, 2, { start: upper.start, end: lower.end, bitId: upper.bitId ?? lower.bitId })
  return normalize(text, next)
}

export function reassign(text: string, segments: Segment[], index: number, bitId: string | null): Segment[] {
  if (!segments[index]) return segments
  return normalize(text, segments.map((segment, position) => position === index ? { ...segment, bitId } : { ...segment }))
}

const spansByBit = (segments: Segment[]) => {
  const map = new Map<string, [number, number][]>()
  for (const segment of segments) {
    if (!segment.bitId) continue
    map.set(segment.bitId, [...(map.get(segment.bitId) ?? []), [segment.start, segment.end]])
  }
  return map
}

export function sliceSpans(text: string, spans: [number, number][]) {
  return spans.map(([start, end]) => text.slice(start, end).trim()).join('\n\n…\n\n')
}

// The versions and outline changes that save a corrected list. A bit whose stretches changed is
// considered checked; untouched bits keep their "check" flag.
export function planSave(text: string, before: Segment[], after: Segment[], previous: SpanVersion[], outlineIds: Set<string>) {
  const beforeSpans = spansByBit(before)
  const afterSpans = spansByBit(after)
  const reviewFlag = new Map(previous.map(version => [version.bit_id, version.needs_review ?? false]))
  const versions = [...afterSpans].map(([bitId, spans]) => {
    const touched = JSON.stringify(spans) !== JSON.stringify(beforeSpans.get(bitId) ?? null)
    return { bit_id: bitId, spans, body: sliceSpans(text, spans), needs_review: touched ? false : reviewFlag.get(bitId) ?? false }
  })
  const add = [...afterSpans.keys()].filter(bitId => !outlineIds.has(bitId))
  const remove = [...beforeSpans.keys()].filter(bitId => !afterSpans.has(bitId) && outlineIds.has(bitId))
  return { versions, add, remove }
}

// Stable colours per set: bits take palette slots in the order they first appear.
export function colourSlots(segments: Segment[]): Map<string, number> {
  const slots = new Map<string, number>()
  for (const segment of segments) {
    if (segment.bitId && !slots.has(segment.bitId)) slots.set(segment.bitId, slots.size % 8)
  }
  return slots
}
