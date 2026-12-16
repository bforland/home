// Turning a Gemini Transcribe result into the set's transcript plus word timings.
// Timings are stored as [startChar, endChar, startMs, endMs] per word, with character offsets
// into the stored transcript, so a span of text maps straight to a stretch of audio.

export type WordTiming = [number, number, number, number]

export interface WordInfo {
  type?: string
  text?: string
  start_index?: number
  end_index?: number
  start_offset?: string | number
  end_offset?: string | number
}

interface ContentItem { type?: string; text?: string; annotations?: WordInfo[] }
export interface Interaction {
  id?: string
  status?: string
  steps?: { type?: string; content?: ContentItem[] }[]
  errors?: unknown
}

export const PAUSE_MS = 1500

// "1.250s" (or a bare number of seconds) to milliseconds.
export function parseOffset(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 1000) : null
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^(\d+(?:\.\d+)?)s?$/)
  return match ? Math.round(Number(match[1]) * 1000) : null
}

// Maps UTF-8 byte offsets (what Gemini reports) to JavaScript string indices.
function byteToIndex(text: string) {
  const map = new Map<number, number>()
  let bytes = 0
  let index = 0
  for (const character of text) {
    map.set(bytes, index)
    bytes += new TextEncoder().encode(character).length
    index += character.length
  }
  map.set(bytes, index)
  return (byte: number) => map.get(byte) ?? null
}

// Words with timings, located in the text by their byte offsets, or by searching forward when
// offsets are missing.
export function wordsFromContent(text: string, annotations: WordInfo[] = []): WordTiming[] {
  const toIndex = byteToIndex(text)
  const lower = text.toLowerCase()
  const words: WordTiming[] = []
  let cursor = 0
  for (const info of annotations) {
    if (info.type && info.type !== 'word_info') continue
    const startMs = parseOffset(info.start_offset)
    const endMs = parseOffset(info.end_offset)
    if (startMs === null || endMs === null) continue
    let start = typeof info.start_index === 'number' ? toIndex(info.start_index) : null
    let end = typeof info.end_index === 'number' ? toIndex(info.end_index) : null
    if (start === null || end === null || start < cursor || end <= start) {
      const word = info.text?.trim().toLowerCase()
      const found = word ? lower.indexOf(word, cursor) : -1
      if (found < 0) continue
      start = found
      end = found + word!.length
    }
    words.push([start, end, startMs, Math.max(startMs, endMs)])
    cursor = end
  }
  return words
}

// Breaks the transcript into sections where the speaker pauses, the way Recorder does, and
// moves the word offsets to match. Punctuation between words is kept.
export function paragraphize(text: string, words: WordTiming[], pauseMs = PAUSE_MS) {
  if (!words.length) return { text: text.trim(), words }
  let out = ''
  const moved: WordTiming[] = []
  let previous: WordTiming | null = null
  for (const word of words) {
    const between = text.slice(previous ? previous[1] : 0, word[0])
    if (!previous) out += between.trimStart()
    else if (word[2] - previous[3] >= pauseMs) out += `${between.replace(/\s+/g, '')}\n\n`
    else out += between
    const start = out.length
    out += text.slice(word[0], word[1])
    moved.push([start, out.length, word[2], word[3]])
    previous = word
  }
  out += text.slice(previous![1]).trimEnd()
  return { text: out, words: moved }
}

// The finished interaction's transcript text and word timings.
export function resultFromInteraction(interaction: Interaction) {
  let text = ''
  const words: WordTiming[] = []
  for (const step of interaction.steps ?? []) {
    for (const item of step.content ?? []) {
      if (item.type !== 'text' || !item.text) continue
      const offset = text ? text.length + 2 : 0
      text = text ? `${text}\n\n${item.text}` : item.text
      for (const [start, end, startMs, endMs] of wordsFromContent(item.text, item.annotations)) words.push([start + offset, end + offset, startMs, endMs])
    }
  }
  if (!text.trim()) throw new Error('Gemini returned an empty transcript')
  return paragraphize(text, words)
}

const MIME_TYPES: Record<string, string> = {
  m4a: 'audio/m4a', mp4: 'audio/m4a', aac: 'audio/aac', mp3: 'audio/mp3', wav: 'audio/wav',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm',
}

export function audioMimeType(path: string) {
  const extension = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  return MIME_TYPES[extension] ?? null
}

// A readable reason from a failed interaction's errors.
export function interactionError(interaction: Interaction) {
  const errors = Array.isArray(interaction.errors) ? interaction.errors : interaction.errors ? [interaction.errors] : []
  const messages = errors.map(error => typeof error === 'string' ? error : (error as { message?: string; code?: string })?.message ?? (error as { code?: string })?.code ?? '')
    .filter(Boolean)
  return messages.join('; ') || `Transcription ${interaction.status ?? 'failed'}`
}
