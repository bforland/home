// Caption files (YouTube Studio's .srt, .vtt or .sbv download) turned into a set transcript with
// word timings, in the same shape Gemini transcripts use: [startChar, endChar, startMs, endMs] per
// word, with a new paragraph at every pause of 1.5 seconds or more.
import { paragraphize, type WordTiming } from '../../../../supabase/functions/_shared/transcribe'

export interface Cue { startMs: number; endMs: number; text: string }
export interface TimedTranscript { text: string; words: WordTiming[] }

// "01:02:03,450", "02:03.450", "0:02:03.450" (SBV) or "02:03" to milliseconds.
function parseTime(value: string): number | null {
  const match = value.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/)
  if (!match) return null
  const [, hours = '0', minutes, seconds, fraction = '0'] = match
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(fraction.padEnd(3, '0'))
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

// Caption text without markup: <i>, <font>, VTT voice and class tags, karaoke timestamps, {\an8}.
function cleanText(text: string) {
  return text
    .replace(/<[^>]*>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&(#\d+|[a-z]+);/gi, (entity, name: string) => {
      if (ENTITIES[name.toLowerCase()] !== undefined) return ENTITIES[name.toLowerCase()]
      return name.startsWith('#') ? String.fromCodePoint(Number(name.slice(1))) : entity
    })
    .replace(/\s+/g, ' ')
    .trim()
}

const TIMING_LINE = /^\s*((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)/
const SBV_LINE = /^\s*(\d+:\d{2}:\d{2}\.\d{1,3}),(\d+:\d{2}:\d{2}\.\d{1,3})\s*$/

// The cues in an SRT, WebVTT or SBV file, or null when the text isn't a caption file.
export function parseCaptions(raw: string): Cue[] | null {
  const lines = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
  const cues: (Cue & { lines: string[] })[] = []
  let current: Cue | null = null
  let cueLines: string[] = []
  const finish = () => {
    const cleaned = cueLines.map(cleanText).filter(Boolean)
    if (current && cleaned.length) cues.push({ ...current, text: cleaned.join(' '), lines: cleaned })
    current = null
    cueLines = []
  }
  for (const [index, line] of lines.entries()) {
    // An SRT cue number right before a timing line, even without a blank line in between.
    if (/^\s*\d+\s*$/.test(line) && TIMING_LINE.test(lines[index + 1] ?? '')) continue
    const timing = line.match(TIMING_LINE) ?? line.match(SBV_LINE)
    if (timing) {
      finish()
      const startMs = parseTime(timing[1]), endMs = parseTime(timing[2])
      if (startMs !== null && endMs !== null) current = { startMs, endMs: Math.max(startMs, endMs), text: '' }
      continue
    }
    if (!line.trim()) { finish(); continue }
    if (current) cueLines.push(line)
    // Anything else outside a cue (SRT numbers, the WEBVTT header, NOTE and STYLE blocks) is skipped.
  }
  finish()
  if (!cues.length) return null

  cues.sort((a, b) => a.startMs - b.startMs)
  // YouTube's rolling captions repeat the previous cue's last line as the next cue's first line.
  // When a file does that throughout, the repeated line is dropped. (Checked across the file, so an
  // ordinary file where one line happens to match the last isn't touched.)
  const repeatsLine = (index: number) => index > 0 && cues[index].lines.length > 1 && cues[index].lines[0] === cues[index - 1].lines[cues[index - 1].lines.length - 1]
  const rolling = cues.filter((_, index) => repeatsLine(index)).length >= Math.max(2, cues.length / 3)
  return cues.map(({ lines, ...cue }, index) => rolling && repeatsLine(index) ? { ...cue, text: lines.slice(1).join(' ') } : cue)
}

// The transcript and word timings for a list of cues. Each cue's time is spread across its words
// by length, which is close enough to play a bit and to time it.
export function transcriptFromCues(cues: Cue[]): TimedTranscript {
  let text = ''
  const words: WordTiming[] = []
  for (const cue of cues) {
    if (text) text += ' '
    const offset = text.length
    text += cue.text
    const span = cue.endMs - cue.startMs
    for (const match of cue.text.matchAll(/\S+/g)) {
      const start = match.index!, end = start + match[0].length
      words.push([offset + start, offset + end,
        Math.round(cue.startMs + span * start / cue.text.length), Math.round(cue.startMs + span * end / cue.text.length)])
    }
  }
  return paragraphize(text, words)
}

const CAPTION_FILE = /\.(srt|vtt|sbv)$/i

// A loaded transcript file: plain text as it is, or a caption file as text plus timings.
export function readTranscriptFile(name: string, contents: string): { text: string; timed: TimedTranscript | null } {
  const cues = CAPTION_FILE.test(name) || new RegExp(TIMING_LINE.source, 'm').test(contents) ? parseCaptions(contents) : null
  if (!cues) return { text: contents, timed: null }
  const timed = transcriptFromCues(cues)
  return { text: timed.text, timed }
}

// "7:32" for a summary line.
export function formatDuration(ms: number) {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
