import { describe, expect, it } from 'vitest'
import { formatDuration, parseCaptions, readTranscriptFile, transcriptFromCues } from './captions'

// The shape YouTube Studio's .srt download has: numbered cues, comma milliseconds, CRLF, a BOM.
const SRT = '﻿1\r\n00:00:01,000 --> 00:00:03,000\r\nso my dog goes to a groomer now\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,500\r\nevery Tuesday\r\n\r\n3\r\n00:00:08,000 --> 00:00:09,000\r\n[Laughter]\r\n\r\n4\r\n00:01:10,250 --> 00:01:12,000\r\nanyway I flew\r\nhere today\r\n'

describe('parseCaptions', () => {
  it('reads SRT cues, joining multi-line cues', () => {
    expect(parseCaptions(SRT)).toEqual([
      { startMs: 1000, endMs: 3000, text: 'so my dog goes to a groomer now' },
      { startMs: 3000, endMs: 5500, text: 'every Tuesday' },
      { startMs: 8000, endMs: 9000, text: '[Laughter]' },
      { startMs: 70250, endMs: 72000, text: 'anyway I flew here today' },
    ])
  })
  it('reads WebVTT with a header, NOTE blocks, cue ids, settings, short times and markup', () => {
    const vtt = 'WEBVTT\nKind: captions\nLanguage: en\n\nNOTE made by Studio\n\nintro\n00:01.000 --> 00:02.500 align:start position:0%\n<v Blake>Hello <i>Denver</i> &amp; friends</v>\n\n00:02.500 --> 00:04.000\nit&#39;s good to be here\n'
    expect(parseCaptions(vtt)).toEqual([
      { startMs: 1000, endMs: 2500, text: 'Hello Denver & friends' },
      { startMs: 2500, endMs: 4000, text: "it's good to be here" },
    ])
  })
  it('reads SBV', () => {
    expect(parseCaptions('0:00:01.000,0:00:02.000\nfirst line\n\n0:00:02.000,0:00:04.000\nsecond line\n')).toEqual([
      { startMs: 1000, endMs: 2000, text: 'first line' },
      { startMs: 2000, endMs: 4000, text: 'second line' },
    ])
  })
  it('drops the repeated text of rolling captions', () => {
    const rolling = ['00:00:01.000 --> 00:00:02.000\nso my dog', '00:00:02.000 --> 00:00:03.000\nso my dog\ngoes to a groomer',
      '00:00:03.000 --> 00:00:04.000\ngoes to a groomer\nevery Tuesday', '00:00:04.000 --> 00:00:05.000\nevery Tuesday\nshe comes back']
    expect(parseCaptions(`WEBVTT\n\n${rolling.join('\n\n')}`)!.map(cue => cue.text)).toEqual(['so my dog', 'goes to a groomer', 'every Tuesday', 'she comes back'])
  })
  it('keeps a line that happens to repeat the one before in an ordinary file', () => {
    const text = parseCaptions('1\n00:00:01,000 --> 00:00:02,000\nNo.\n\n2\n00:00:02,000 --> 00:00:03,000\nNo. No way.\n\n3\n00:00:03,000 --> 00:00:04,000\nThat is wild\n')!.map(cue => cue.text)
    expect(text).toEqual(['No.', 'No. No way.', 'That is wild'])
  })
  it('skips cue numbers even without blank lines between cues', () => {
    expect(parseCaptions('1\n00:00:01,000 --> 00:00:02,000\nhello\n2\n00:00:02,000 --> 00:00:03,000\nthere\n')!.map(cue => cue.text)).toEqual(['hello', 'there'])
  })
  it('returns null for text that is not captions', () => {
    expect(parseCaptions('So my dog goes to a groomer now.\n\nEvery Tuesday.')).toBeNull()
  })
})

describe('transcriptFromCues', () => {
  it('spreads each cue across its words and starts a paragraph at pauses of 1.5 s or more', () => {
    const { text, words } = transcriptFromCues(parseCaptions(SRT)!)
    expect(text).toBe('so my dog goes to a groomer now every Tuesday\n\n[Laughter]\n\nanyway I flew here today')
    // Every timing points at its word in the final text.
    const spoken = words.map(([start, end]) => text.slice(start, end))
    expect(spoken).toEqual(text.split(/\s+/))
    // "so" (2 of the first cue's 31 characters) starts it; "now" ends it; "every" starts the second.
    expect(words[0].slice(2)).toEqual([1000, 1129])
    expect(words[7][3]).toBe(3000)
    expect(words[8][2]).toBe(3000)
    // Times only move forward.
    for (let index = 1; index < words.length; index += 1) expect(words[index][2]).toBeGreaterThanOrEqual(words[index - 1][2])
    expect(words[words.length - 1][3]).toBe(72000)
  })
})

describe('readTranscriptFile', () => {
  it('turns a caption file into text with timings', () => {
    const loaded = readTranscriptFile('set.srt', SRT)
    expect(loaded.timed?.words).toHaveLength(16)
    expect(loaded.text).toBe(loaded.timed?.text)
  })
  it('spots captions saved with a .txt name', () => {
    expect(readTranscriptFile('captions.txt', SRT).timed).not.toBeNull()
  })
  it('leaves plain text as it is', () => {
    expect(readTranscriptFile('set.txt', 'Hello Denver!\n')).toEqual({ text: 'Hello Denver!\n', timed: null })
  })
  it('formats durations', () => {
    expect(formatDuration(72000)).toBe('1:12')
    expect(formatDuration(452400)).toBe('7:32')
  })
})
