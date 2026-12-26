import { describe, expect, it } from 'vitest'
import { classifyShare, classifySharedFile, extractRecorderUrl, MAX_AUDIO_BYTES, sharedSummary } from './sharedRecording'

const file = (name: string, type: string, size = 1000) => ({ name, type, size })

describe('classifySharedFile', () => {
  it.each([
    [file('set.m4a', 'audio/mp4'), 'audio'], [file('set.m4a', ''), 'audio'], [file('set.bin', 'audio/mpeg'), 'audio'],
    [file('New Recording 4.qta', ''), 'audio'], [file('voice.3ga', ''), 'audio'],
    [file('set.txt', 'text/plain'), 'transcript'], [file('transcript.TXT', ''), 'transcript'],
    [file('photo.jpg', 'image/jpeg'), 'other'],
  ] as const)('%j is %s', (input, expected) => expect(classifySharedFile(input)).toBe(expected))
})

describe('extractRecorderUrl', () => {
  it('finds a Recorder link in prose and trims trailing punctuation', () => {
    expect(extractRecorderUrl('Check out my recording: https://recorder.google.com/abc-123.')).toBe('https://recorder.google.com/abc-123')
    expect(extractRecorderUrl('(see https://recorder.google.com/x?y=1)')).toBe('https://recorder.google.com/x?y=1')
  })
  it('looks through several fields and ignores other hosts', () => {
    expect(extractRecorderUrl('', 'nothing', 'https://recorder.google.com/z')).toBe('https://recorder.google.com/z')
    expect(extractRecorderUrl('https://example.com/recorder.google.com/x', 'https://evil-recorder.google.com.example.org/x')).toBeNull()
    expect(extractRecorderUrl(undefined, '')).toBeNull()
  })
  it('rejects http links', () => expect(extractRecorderUrl('http://recorder.google.com/x')).toBeNull())
})

describe('classifyShare', () => {
  it('recognizes a typical Recorder link share', () => {
    const result = classifyShare({ title: 'Open mic at Comedy Works', text: 'Listen: https://recorder.google.com/abc', url: '', files: [] })
    expect(result).toMatchObject({ audio: null, transcriptFile: null, transcriptText: null, recorderUrl: 'https://recorder.google.com/abc', notes: 'Open mic at Comedy Works' })
  })
  it('picks the largest audio under the limit when several arrive', () => {
    const small = file('a.m4a', 'audio/mp4', 100), big = file('b.m4a', 'audio/mp4', 5000), huge = file('c.m4a', 'audio/mp4', MAX_AUDIO_BYTES + 1)
    expect(classifyShare({ files: [small, huge, big] }).audio).toBe(big)
  })
  it('flags audio that is over the 50 MB limit', () => {
    const huge = file('c.m4a', 'audio/mp4', MAX_AUDIO_BYTES + 1)
    expect(classifyShare({ files: [huge] })).toMatchObject({ audio: null, audioTooLarge: true })
    expect(classifyShare({ files: [] }).audioTooLarge).toBe(false)
  })
  it('names audio in a format that cannot be stored, unless a usable file came too', () => {
    const qta = file('New Recording 4.qta', 'audio/quicktime'), m4a = file('a.m4a', 'audio/x-m4a')
    expect(classifyShare({ files: [qta] })).toMatchObject({ audio: null, audioTooLarge: false, audioUnsupported: 'New Recording 4.qta' })
    expect(classifyShare({ files: [qta, m4a] })).toMatchObject({ audio: m4a, audioUnsupported: null })
    expect(classifyShare({ files: [] }).audioUnsupported).toBeNull()
  })
  it('uses a .txt file as the transcript, preferring the largest', () => {
    const short = file('a.txt', 'text/plain', 10), long = file('b.txt', 'text/plain', 900)
    expect(classifyShare({ files: [short, long, file('x.m4a', 'audio/mp4')] }).transcriptFile).toBe(long)
  })
  it('treats long shared text as a transcript but not a short caption', () => {
    const long = 'word '.repeat(80)
    expect(classifyShare({ text: long, files: [] }).transcriptText).toBe(long.trim())
    expect(classifyShare({ text: 'Listen https://recorder.google.com/abc', files: [] }).transcriptText).toBeNull()
  })
  it('leaves notes empty for URLs or very long titles', () => {
    expect(classifyShare({ title: 'https://recorder.google.com/abc', files: [] }).notes).toBeNull()
    expect(classifyShare({ title: 'x'.repeat(121), files: [] }).notes).toBeNull()
    expect(classifyShare({ title: '  ', files: [] }).notes).toBeNull()
  })
})

describe('sharedSummary', () => {
  it('lists what arrived', () => {
    expect(sharedSummary({ audio: true, transcript: true, link: true })).toBe('Ready to add: audio ✓ · transcript ✓ · link ✓')
    expect(sharedSummary({ audio: false, transcript: false, link: true })).toBe('Ready to add: link ✓')
    expect(sharedSummary({ audio: false, transcript: false, link: false })).toBe('')
  })
})
