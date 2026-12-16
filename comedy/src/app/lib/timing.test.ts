import { describe, expect, it } from 'vitest'
import { bitLength, formatClock, rangeTime, sectionsIn, spansTime, type WordTiming } from './timing'

const text = 'Hi there.\n\nSo my dog.\n\nThanks!'
const words: WordTiming[] = [[0, 2, 0, 300], [3, 8, 300, 700], [11, 13, 3000, 3200], [14, 16, 3200, 3400], [17, 20, 3400, 3900], [23, 29, 6000, 6500]]

describe('timing', () => {
  it('finds the audio for a stretch of text', () => {
    expect(rangeTime(words, 11, 21)).toEqual({ startMs: 3000, endMs: 3900, durationMs: 900 })
    expect(rangeTime(words, 9, 11)).toBeNull()
    expect(rangeTime(null, 0, 5)).toBeNull()
  })
  it('adds up several stretches', () => {
    expect(spansTime(words, [[0, 9], [23, 30]])).toEqual({ startMs: 0, endMs: 6500, durationMs: 1200 })
    expect(spansTime(words, null)).toBeNull()
  })
  it('splits a stretch into its sections', () => {
    expect(sectionsIn(text, 0, text.length).map(section => text.slice(section.start, section.end))).toEqual(['Hi there.', 'So my dog.', 'Thanks!'])
    expect(sectionsIn(text, 11, 21).map(section => text.slice(section.start, section.end))).toEqual(['So my dog.'])
  })
  it('formats a clock', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(125400)).toBe('2:05')
    expect(formatClock(3725000)).toBe('1:02:05')
  })
})

describe('bitLength', () => {
  const times = [
    { version_id: 'v1', bit_id: 'dog', performed_at: '2026-12-01T03:00:00Z', duration_ms: 150000 },
    { version_id: 'v2', bit_id: 'dog', performed_at: '2026-12-10T03:00:00Z', duration_ms: 160000 },
    { version_id: 'v3', bit_id: 'tsa', performed_at: '2026-12-05T03:00:00Z', duration_ms: 60000 },
  ]
  it('uses the starred version when it has a time', () => {
    expect(bitLength(times, 'dog', 'v1')).toEqual({ ms: 150000, starred: true })
  })
  it('otherwise uses the most recent telling', () => {
    expect(bitLength(times, 'dog', null)).toEqual({ ms: 160000, starred: false })
    expect(bitLength(times, 'dog', 'draft-without-time')).toEqual({ ms: 160000, starred: false })
  })
  it('has nothing for a bit without timed tellings', () => {
    expect(bitLength(times, 'sour', null)).toBeNull()
  })
})
