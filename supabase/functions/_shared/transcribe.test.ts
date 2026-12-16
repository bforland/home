import { describe, expect, it } from 'vitest'
import { audioMimeType, interactionError, paragraphize, parseOffset, resultFromInteraction, wordsFromContent, type WordInfo } from './transcribe'

const word = (text: string, start: number, end: number, from: number, to: number): WordInfo =>
  ({ type: 'word_info', text, start_index: start, end_index: end, start_offset: `${from}s`, end_offset: `${to}s` })

describe('parseOffset', () => {
  it('reads seconds', () => {
    expect(parseOffset('0.100s')).toBe(100)
    expect(parseOffset('75s')).toBe(75000)
    expect(parseOffset(1.5)).toBe(1500)
    expect(parseOffset('soon')).toBeNull()
    expect(parseOffset(undefined)).toBeNull()
  })
})

describe('wordsFromContent', () => {
  it('converts UTF-8 byte offsets to string indices', () => {
    const text = 'Café, nice.'
    // "Café" is 5 bytes; ", " follows; "nice" starts at byte 7.
    expect(wordsFromContent(text, [word('Café', 0, 5, 0, 0.4), word('nice', 7, 11, 0.5, 0.8)]))
      .toEqual([[0, 4, 0, 400], [6, 10, 500, 800]])
  })
  it('searches forward when offsets are missing', () => {
    const text = 'Hello world hello'
    const infos: WordInfo[] = [
      { text: 'Hello', start_offset: '0s', end_offset: '0.3s' },
      { text: 'world', start_offset: '0.3s', end_offset: '0.6s' },
      { text: 'hello', start_offset: '0.7s', end_offset: '1s' },
    ]
    expect(wordsFromContent(text, infos).map(([start, end]) => text.slice(start, end))).toEqual(['Hello', 'world', 'hello'])
  })
  it('skips entries without timings', () => {
    expect(wordsFromContent('Hi', [{ type: 'word_info', text: 'Hi' }])).toEqual([])
  })
})

describe('paragraphize', () => {
  it('starts a new section at a long pause and keeps offsets on the words', () => {
    const text = 'Thanks. So my dog, anyway.'
    const words = wordsFromContent(text, [
      word('Thanks', 0, 6, 0, 0.5), word('So', 8, 10, 3, 3.2), word('my', 11, 13, 3.2, 3.4), word('dog', 14, 17, 3.4, 3.7), word('anyway', 19, 25, 3.8, 4.2),
    ])
    const result = paragraphize(text, words)
    expect(result.text).toBe('Thanks.\n\nSo my dog, anyway.')
    expect(result.words.map(([start, end]) => result.text.slice(start, end))).toEqual(['Thanks', 'So', 'my', 'dog', 'anyway'])
    expect(result.words[1].slice(2)).toEqual([3000, 3200])
  })
  it('leaves text alone with no words', () => {
    expect(paragraphize('  Hi  ', [])).toEqual({ text: 'Hi', words: [] })
  })
})

describe('resultFromInteraction', () => {
  it('reads the transcript and words from the steps', () => {
    const result = resultFromInteraction({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Hello world', annotations: [word('Hello', 0, 5, 0.1, 0.4), word('world', 6, 11, 0.5, 0.9)] }] }] })
    expect(result).toEqual({ text: 'Hello world', words: [[0, 5, 100, 400], [6, 11, 500, 900]] })
  })
  it('refuses an empty transcript', () => {
    expect(() => resultFromInteraction({ steps: [] })).toThrow(/empty/)
  })
})

describe('helpers', () => {
  it('maps audio types Gemini accepts', () => {
    expect(audioMimeType('u/s.m4a')).toBe('audio/m4a')
    expect(audioMimeType('u/s.MP3')).toBe('audio/mp3')
    expect(audioMimeType('u/s.xyz')).toBeNull()
  })
  it('explains a failure', () => {
    expect(interactionError({ status: 'failed', errors: [{ code: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' }] })).toBe('Quota exceeded')
    expect(interactionError({ status: 'cancelled' })).toBe('Transcription cancelled')
  })
})
