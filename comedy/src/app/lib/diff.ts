// Word-level diff between two versions of a bit. Versions are a few hundred words, so a plain LCS
// table is fast enough; very long inputs fall back to a whole-text replacement.

export type DiffKind = 'same' | 'add' | 'del'
export interface DiffChunk { kind: DiffKind; text: string }

const MAX_CELLS = 4_000_000
const tokens = (text: string) => text.split(/\s+/).filter(Boolean)
const comparable = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '').replace(/’/g, "'")

// Diff `before` → `after`. Words that differ only in case or punctuation count as the same, and
// keep the newer spelling.
export function diffWords(before: string, after: string): DiffChunk[] {
  const left = tokens(before)
  const right = tokens(after)
  if (left.length * right.length > MAX_CELLS) {
    return [...(left.length ? [{ kind: 'del' as const, text: left.join(' ') }] : []), ...(right.length ? [{ kind: 'add' as const, text: right.join(' ') }] : [])]
  }
  const a = left.map(comparable)
  const b = right.map(comparable)
  const width = b.length + 1
  const table = new Uint32Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] = a[i] === b[j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
    }
  }
  const chunks: DiffChunk[] = []
  const push = (kind: DiffKind, word: string) => {
    const last = chunks[chunks.length - 1]
    if (last?.kind === kind) last.text += ` ${word}`
    else chunks.push({ kind, text: word })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', right[j]); i++; j++ }
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) { push('del', left[i]); i++ }
    else { push('add', right[j]); j++ }
  }
  while (i < a.length) push('del', left[i++])
  while (j < b.length) push('add', right[j++])
  return chunks
}

export function diffCounts(chunks: DiffChunk[]) {
  let added = 0
  let removed = 0
  for (const chunk of chunks) {
    const count = tokens(chunk.text).length
    if (chunk.kind === 'add') added += count
    if (chunk.kind === 'del') removed += count
  }
  return { added, removed }
}

export const wordCount = (text: string) => tokens(text).length
