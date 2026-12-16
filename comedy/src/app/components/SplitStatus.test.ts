import { describe, expect, it } from 'vitest'
import { splitSummary } from './SplitStatus'

describe('splitSummary', () => {
  it('says nothing when the split was skipped', () => {
    expect(splitSummary({ status: 'skipped', reason: 'unchanged' })).toBe('')
  })

  it('lists what happened', () => {
    expect(splitSummary({ status: 'split', versions: 1, needs_review: 0, added_to_outline: 0, not_found: 0 })).toBe('Found 1 bit in the transcript')
    expect(splitSummary({ status: 'split', versions: 4, needs_review: 2, added_to_outline: 1, not_found: 1 }))
      .toBe("Found 4 bits in the transcript · 2 to check · added 1 to the outline · 1 couldn't be placed")
  })
})
