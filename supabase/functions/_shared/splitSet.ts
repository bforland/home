import { findPassage, openingWords, sliceSpans, words, type Span } from './excerpt.ts'

export interface OutlineBit { bit_id: string; title: string; sub_bits: string[] }
export interface LibraryBit { bit_id: string; title: string; sub_bits: string[]; opening: string | null }
export interface SetForSplit { id: string; transcript: string | null; bits_split_hash: string | null }
export interface SplitVersion { bit_id: string; body: string; spans: Span[]; needs_review: boolean }

export interface SplitStore {
  getSet(setId: string): Promise<SetForSplit | null>
  getSplitHash(setId: string): Promise<string | null>
  getOutline(setId: string): Promise<OutlineBit[]>
  getLibrary(): Promise<LibraryBit[]>
  applySplit(setId: string, versions: SplitVersion[], addToOutline: string[]): Promise<void>
  recordError(setId: string, message: string): Promise<void>
}

export interface ClaudeSegment { bit_id: string; start_quote: string; end_quote: string; confidence: string }
export type AskClaude = (prompt: string) => Promise<ClaudeSegment[]>

export type SplitResult =
  | { status: 'skipped'; reason: 'no_transcript' | 'no_outline' | 'unchanged' }
  | { status: 'split'; versions: number; needs_review: number; added_to_outline: number; not_found: number }

export const NOT_A_BIT = 'none'
export const MAX_LIBRARY_BITS = 300
export const MAX_TRANSCRIPT_CHARACTERS = 120000

export const SEGMENTS_SCHEMA = {
  type: 'object',
  properties: {
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          bit_id: { type: 'string', description: `An id from the outline or the library, or "${NOT_A_BIT}" when this stretch is not a bit.` },
          start_quote: { type: 'string', description: 'The first 6 to 12 words of the segment, copied exactly from the transcript.' },
          end_quote: { type: 'string', description: 'The last 6 to 12 words of the segment, copied exactly from the transcript.' },
          confidence: { type: 'string', enum: ['high', 'low'] },
        },
        required: ['bit_id', 'start_quote', 'end_quote', 'confidence'],
        additionalProperties: false,
      },
    },
  },
  required: ['segments'],
  additionalProperties: false,
} as const

const bitLine = (bit: { bit_id: string; title: string; sub_bits: string[] }) =>
  `- id ${bit.bit_id}: ${bit.title}${bit.sub_bits.length ? ` (sub-bits: ${bit.sub_bits.join('; ')})` : ''}`

export function buildPrompt(transcript: string, outline: OutlineBit[], library: LibraryBit[]): string {
  const outlineIds = new Set(outline.map(bit => bit.bit_id))
  const others = library.filter(bit => !outlineIds.has(bit.bit_id))
  const openings = library.filter(bit => bit.opening)
  return [
    'This is the automatic transcript of one stand-up comedy set. Split it into segments, in the order they were performed, and say which bit each segment is.',
    '',
    'The comedian wrote this outline of the set, using short names from their notebook. It is usually in performance order, but it can be incomplete or out of order:',
    '<outline>', ...outline.map(bitLine), '</outline>',
    '',
    'These are the other bits the comedian has. A bit not in the outline may still have been performed:',
    '<library>', ...(others.length ? others.map(bitLine) : ['(none)']), '</library>',
    '',
    'How recent versions of known bits open, to help recognise them even when the name does not match:',
    '<openings>', ...(openings.length ? openings.map(bit => `- id ${bit.bit_id}: ${bit.opening}`) : ['(none yet)']), '</openings>',
    '',
    'Rules:',
    `- Use bit_id "${NOT_A_BIT}" for anything that is not one of these bits: greetings, crowd work, banter with the host, transitions, and material you cannot match.`,
    '- A sub-bit is part of its parent bit. Tags and short riffs belong to the bit they follow.',
    '- If a bit comes back later in the set as a callback, give that later stretch its own segment with the same bit_id.',
    '- Segments must not overlap, and must follow the transcript order.',
    '- Quotes must be copied word for word from the transcript, including any transcription mistakes.',
    '- Use confidence "low" when you are unsure which bit a segment is, or where it starts or ends.',
    '- Never invent a bit id.',
    '',
    '<transcript>', transcript, '</transcript>',
  ].join('\n')
}

// Turn the model's segments into one version per bit: cut each segment from the transcript and join
// callbacks. Unknown ids and segments whose quotes cannot be found are counted, not saved.
export function versionsFromSegments(transcript: string, segments: ClaudeSegment[], knownIds: Set<string>, outlineIds: Set<string>) {
  const all = words(transcript)
  const byBit = new Map<string, { spans: Span[]; low: boolean }>()
  let cursor = 0
  let notFound = 0
  for (const segment of segments) {
    const bitId = segment.bit_id.trim()
    const match = findPassage(transcript, all, segment.start_quote, segment.end_quote, cursor)
      ?? findPassage(transcript, all, segment.start_quote, segment.end_quote, 0)
    if (!match) { if (bitId !== NOT_A_BIT) notFound++; continue }
    if (match.nextWord > cursor) cursor = match.nextWord
    if (bitId === NOT_A_BIT) continue
    if (!knownIds.has(bitId)) { notFound++; continue }
    const entry = byBit.get(bitId) ?? { spans: [], low: false }
    entry.spans.push(match.span)
    entry.low ||= segment.confidence.toLowerCase() !== 'high'
    byBit.set(bitId, entry)
  }
  const versions: SplitVersion[] = [...byBit].map(([bitId, entry]) => {
    const spans = [...entry.spans].sort((left, right) => left[0] - right[0])
    return { bit_id: bitId, body: sliceSpans(transcript, spans), spans, needs_review: entry.low || !outlineIds.has(bitId) }
  })
  const addToOutline = versions.map(version => version.bit_id).filter(bitId => !outlineIds.has(bitId))
  return { versions, addToOutline, notFound }
}

export async function splitSet(setId: string, options: { force?: boolean }, store: SplitStore, ask: AskClaude): Promise<SplitResult> {
  const setRow = await store.getSet(setId)
  if (!setRow) throw new Error('Set not found')
  const transcript = setRow.transcript?.trim() ?? ''
  if (!transcript) return { status: 'skipped', reason: 'no_transcript' }
  const outline = await store.getOutline(setId)
  if (outline.length === 0) return { status: 'skipped', reason: 'no_outline' }
  const hash = await store.getSplitHash(setId)
  if (!options.force && hash && hash === setRow.bits_split_hash) return { status: 'skipped', reason: 'unchanged' }

  try {
    const library = (await store.getLibrary()).slice(0, MAX_LIBRARY_BITS)
      .map(bit => ({ ...bit, opening: bit.opening ? openingWords(bit.opening, 40) : null }))
    const segments = await ask(buildPrompt(transcript.slice(0, MAX_TRANSCRIPT_CHARACTERS), outline, library))
    const knownIds = new Set([...outline.map(bit => bit.bit_id), ...library.map(bit => bit.bit_id)])
    const outlineIds = new Set(outline.map(bit => bit.bit_id))
    const { versions, addToOutline, notFound } = versionsFromSegments(setRow.transcript ?? '', segments, knownIds, outlineIds)
    await store.applySplit(setId, versions, addToOutline)
    return {
      status: 'split',
      versions: versions.length,
      needs_review: versions.filter(version => version.needs_review).length,
      added_to_outline: addToOutline.length,
      not_found: notFound,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await store.recordError(setId, message.slice(0, 500)).catch(() => undefined)
    throw error
  }
}
