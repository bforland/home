import { describe, expect, it } from 'vitest'
import { importHint } from './importHint'

describe('importHint', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15', 'Voice Memos'],
    ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile', 'share it to Comedy tracker'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'M4A, MP3 or WAV'],
  ])('fits %s', (userAgent, expected) => expect(importHint(userAgent)).toContain(expected))
})
