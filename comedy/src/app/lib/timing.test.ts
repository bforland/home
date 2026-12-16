import { describe, expect, it } from 'vitest'
import { formatClock, rangeTime, sectionsIn, spansTime, type WordTiming } from './timing'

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
