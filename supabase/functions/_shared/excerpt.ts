// Locate quoted passages in a transcript by words, ignoring case, punctuation and spacing, so the
// text we store is always cut from the original transcript rather than retyped by a model.

export interface Word { text: string; start: number; end: number }
export type Span = [number, number]

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu
const normalize = (word: string) => word.toLowerCase().replace(/['’]/g, '')

export function words(text: string): Word[] {
  return [...text.matchAll(WORD)].map(match => ({ text: normalize(match[0]), start: match.index, end: match.index + match[0].length }))
}

function findSequence(haystack: Word[], needle: string[], from: number): number {
  if (needle.length === 0) return -1
  outer: for (let index = Math.max(0, from); index + needle.length <= haystack.length; index++) {
    for (let offset = 0; offset < needle.length; offset++) {
      if (haystack[index + offset].text !== needle[offset]) continue outer
    }
    return index
  }
  return -1
}

// Find a quote, falling back to shorter pieces of it when the model misquoted a word. The anchored
// edge (the start of a start quote, the end of an end quote) is kept first, so the cut lands exactly
// when it can; dropping from that edge is the last resort. Returns the matched word range, or null.
function locate(haystack: Word[], quote: string, from: number, anchor: 'start' | 'end'): { first: number; last: number } | null {
  const needle = words(quote).map(word => word.text)
  const keepAnchor = (length: number) => anchor === 'start' ? needle.slice(0, length) : needle.slice(needle.length - length)
  const dropAnchor = (length: number) => anchor === 'start' ? needle.slice(needle.length - length) : needle.slice(0, length)
  for (const piece of [keepAnchor, dropAnchor]) {
    for (let length = needle.length; length >= Math.min(3, needle.length); length--) {
      const part = piece(length)
      const index = findSequence(haystack, part, from)
      if (index >= 0) return { first: index, last: index + part.length - 1 }
    }
  }
  return null
}

// Extend an end offset over closing punctuation and quotes that belong to the last word.
function extendEnd(text: string, end: number): number {
  let cursor = end
  while (cursor < text.length && /[.,!?;:…"'”’)\]-]/.test(text[cursor])) cursor++
  return cursor
}

export interface QuoteMatch { span: Span; nextWord: number }

// Find the passage that opens with startQuote and closes with endQuote, searching from word index
// `fromWord`. The end quote must come after the start quote.
export function findPassage(text: string, all: Word[], startQuote: string, endQuote: string, fromWord = 0): QuoteMatch | null {
  const start = locate(all, startQuote, fromWord, 'start')
  if (!start) return null
  const end = locate(all, endQuote, start.first, 'end')
  if (!end || end.last < start.first) return null
  return { span: [all[start.first].start, extendEnd(text, all[end.last].end)], nextWord: end.last + 1 }
}

export function sliceSpans(text: string, spans: Span[]): string {
  return spans.map(([start, end]) => text.slice(start, end).trim()).join('\n\n…\n\n')
}

export function openingWords(text: string, count: number): string {
  const list = words(text)
  if (list.length <= count) return text.trim()
  return `${text.slice(0, list[count - 1].end).trim()} …`
}
