import { describe, expect, it } from 'vitest'
import { closeGap, describeGaps, formatElapsed, openGap, recordingFileName, recordingLength, recordingWarnings, stageMinutesFor } from './recordings'

describe('gaps', () => {
  it('opens one gap at a time and closes it', () => {
    const open = openGap(openGap([], 1000), 1500)
    expect(open).toEqual([{ fromMs: 1000, toMs: null }])
    const closed = closeGap(open, 101000)
    expect(closed).toEqual([{ fromMs: 1000, toMs: 101000 }])
    expect(closeGap(closed, 200000)).toEqual(closed)
    expect(openGap(closed, 200000)).toHaveLength(2)
  })
  it('describes them, running an open one to the end', () => {
    expect(describeGaps([], 5000)).toBeNull()
    expect(describeGaps([{ fromMs: 1000, toMs: 101000 }, { fromMs: 110000, toMs: null }], 125000)).toContain('0:01 to 1:41, and 1:50 to 2:05')
  })
})

describe('recording details', () => {
  it('measures a recording that was cut off by its saved pieces', () => {
    expect(recordingLength({ startedAt: 1000, stoppedAt: 61000 }, 3)).toBe(60000)
    expect(recordingLength({ startedAt: 1000, stoppedAt: null }, 45)).toBe(90000)
  })
  it.each([[0, '0:00'], [907000, '15:07'], [3599999, '59:59'], [3723000, '1:02:03']])('shows %d ms as %s', (ms, text) => expect(formatElapsed(ms)).toBe(text))
  it.each([[4000, '0.5'], [907000, '15'], [290000, '5'], [320000, '5.5']])('rounds %d ms to %s minutes on stage', (ms, minutes) => expect(stageMinutesFor(ms)).toBe(minutes))
  it('names the file by local date and time, with an extension that matches its type', () => {
    const startedAt = new Date(2026, 11, 5, 20, 4, 9).getTime()
    expect(recordingFileName({ startedAt, type: 'audio/mp4' })).toBe('comedy-set-2026-12-05-200409.m4a')
    expect(recordingFileName({ startedAt, type: 'audio/webm' })).toBe('comedy-set-2026-12-05-200409.webm')
  })
})

describe('recordingWarnings', () => {
  const fine = { elapsedMs: 60000, lastGapMs: null, silent: false, mayLock: false, storageFailing: false }
  it('says nothing when all is well', () => expect(recordingWarnings(fine)).toEqual([]))
  it('says how long the microphone was gone', () => expect(recordingWarnings({ ...fine, lastGapMs: 100000 })[0]).toContain('for 1:40'))
  it('puts a failing save first and mentions the upload limit on a long one', () => {
    const warnings = recordingWarnings({ ...fine, elapsedMs: 66 * 60000, storageFailing: true, silent: true })
    expect(warnings[0]).toContain("couldn't save")
    expect(warnings.at(-1)).toContain('70 minutes')
  })
})
