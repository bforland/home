import { describe, expect, it } from 'vitest'
import { describeLoadError } from './loadError'

describe('describeLoadError', () => {
  it('reports offline when the browser is offline or fetch fails', () => {
    expect(describeLoadError(new Error('anything'), false)).toBe("You're offline. Reconnect to load your data.")
    expect(describeLoadError(new TypeError('Failed to fetch'), true)).toBe("You're offline. Reconnect to load your data.")
    expect(describeLoadError({ message: 'TypeError: Load failed' }, true)).toMatch(/offline/)
  })
  it('passes other messages through', () => {
    expect(describeLoadError({ message: 'permission denied' }, true)).toBe('permission denied')
    expect(describeLoadError('plain', true)).toBe('plain')
  })
})
