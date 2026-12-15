import { describe, expect, it } from 'vitest'
import { ALLOWED_ORIGINS, corsHeadersFor } from './cors'

describe('corsHeadersFor', () => {
  it.each(['https://bforland.gitlab.io', 'http://localhost:5173', 'http://localhost:4173'])('allows the exact trusted origin %s', origin => {
    expect(ALLOWED_ORIGINS).toContain(origin)
    expect(corsHeadersFor(origin)).toEqual({
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    })
  })

  it.each([null, '', 'https://evil.example', 'https://bforland.gitlab.io.evil.example', 'http://localhost:5174'])('omits allow-origin but retains preflight headers for %s', origin => {
    expect(corsHeadersFor(origin)).toEqual({
      Vary: 'Origin',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    })
  })
})
