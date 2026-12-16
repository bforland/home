import { describe, expect, it } from 'vitest'
import { readApiKey } from './apiKey'

describe('readApiKey', () => {
  it('accepts a plain key and trims a trailing newline', () => {
    expect(readApiKey('K', 'sk-ant-abc_123\n')).toEqual({ key: 'sk-ant-abc_123' })
  })
  it('explains a missing or mangled key', () => {
    expect(readApiKey('K', undefined)).toEqual({ error: 'K is not set' })
    expect(readApiKey('K', '“sk-ant-abc”')).toMatchObject({ error: expect.stringContaining('curly quotes') })
    expect(readApiKey('K', 'sk-ant-ab…')).toMatchObject({ error: expect.stringContaining("can't have") })
  })
})
