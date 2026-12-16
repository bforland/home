// Word-level diff between two versions of a bit. Line breaks (with their indentation) are tokens
// too, so bulleted versions keep their shape in the comparison. Versions are a few hundred words,
// so a plain LCS table is fast enough; very long inputs fall back to a whole-text replacement.

export type DiffKind = 'same' | 'add' | 'del'
export interface DiffChunk { kind: DiffKind; text: string }

const MAX_CELLS = 4_000_000
const BULLET_MARK = /^[-*•]$/

const isBreak = (token: string) => token.startsWith('\n')

// Words, plus one "\n<indent>" token per line break.
function tokens(text: string): string[] {
  const out: string[] = []
  text.replace(/\r/g, '').trim().split('\n').forEach((line, index) => {
    if (index > 0) out.push(`\n${line.match(/^[ \t]*/)?.[0] ?? ''}`)
    out.push(...line.trim().split(/\s+/).filter(Boolean))
  })
  // Collapse runs of blank lines to a single paragraph break.
  return out.filter((token, index) => !(isBreak(token) && isBreak(out[index + 1] ?? '') && isBreak(out[index - 1] ?? '')))
}

const comparable = (token: string) => isBreak(token) ? token : token.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}'•*-]/gu, '')
const isWord = (token: string) => !isBreak(token) && /[\p{L}\p{N}]/u.test(token)

// Diff `before` → `after`. Words that differ only in case or punctuation count as the same, and
// keep the newer spelling. Chunk text carries its own spacing and line breaks, ready to render with
// white-space: pre-wrap; bullet marks at the start of a line are shown as "•".
export function diffWords(before: string, after: string): DiffChunk[] {
  const left = tokens(before)
  const right = tokens(after)
  const ops: { kind: DiffKind; token: string }[] = []
  if (left.length * right.length > MAX_CELLS) {
    left.forEach(token => ops.push({ kind: 'del', token }))
    right.forEach(token => ops.push({ kind: 'add', token }))
  } else {
    const a = left.map(comparable)
    const b = right.map(comparable)
    const width = b.length + 1
    const table = new Uint32Array((a.length + 1) * width)
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { ops.push({ kind: 'same', token: right[j] }); i++; j++ }
      else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) ops.push({ kind: 'del', token: left[i++] })
      else ops.push({ kind: 'add', token: right[j++] })
    }
    while (i < a.length) ops.push({ kind: 'del', token: left[i++] })
    while (j < b.length) ops.push({ kind: 'add', token: right[j++] })
  }

  const chunks: DiffChunk[] = []
  let atLineStart = true
  for (const { kind, token } of ops) {
    let piece: string
    if (isBreak(token)) piece = token
    else {
      const shown = atLineStart && BULLET_MARK.test(token) ? '•' : token
      piece = atLineStart ? shown : ` ${shown}`
    }
    atLineStart = isBreak(token)
    const last = chunks[chunks.length - 1]
    if (last?.kind === kind) last.text += piece
    else chunks.push({ kind, text: piece })
  }
  return chunks
}

export function diffCounts(chunks: DiffChunk[]) {
  let added = 0
  let removed = 0
  for (const chunk of chunks) {
    const count = chunk.text.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token)).length
    if (chunk.kind === 'add') added += count
    if (chunk.kind === 'del') removed += count
  }
  return { added, removed }
}

export const wordCount = (text: string) => tokens(text).filter(isWord).length
