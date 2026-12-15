import { describe, expect, it } from 'vitest'
import { isLikelyRecorderInput, normalizeRecorderShareUrl } from './recorderLink'

describe('normalizeRecorderShareUrl', () => {
  it('trims and returns the normalized HTTPS Recorder href', () => {
    expect(normalizeRecorderShareUrl('  https://RECORDER.google.com/share/abc?q=hello world  '))
      .toBe('https://recorder.google.com/share/abc?q=hello%20world')
    expect(normalizeRecorderShareUrl('https://recorder.google.com')).toBe('https://recorder.google.com/')
  })

  it.each(['', '  \n ', 'not a URL', '/share/abc', 'http://recorder.google.com/share/abc',
    'https://example.com', 'https://recorder.google.com.evil.test/share/abc',
    'https://recorder.google.com@evil.test/share/abc', 'javascript:alert(1)'])('rejects %j', (input) => {
    expect(normalizeRecorderShareUrl(input)).toBeNull()
  })
})

describe('isLikelyRecorderInput', () => {
  it('distinguishes blank fields from nonblank input, including invalid URLs', () => {
    expect(isLikelyRecorderInput('')).toBe(false)
    expect(isLikelyRecorderInput(' \n\t ')).toBe(false)
    expect(isLikelyRecorderInput('not a URL')).toBe(true)
    expect(isLikelyRecorderInput(' https://recorder.google.com/share/abc ')).toBe(true)
  })
})
