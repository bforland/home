import { describe, expect, it } from 'vitest'
import { diffCounts, diffWords, wordCount } from './diff'

describe('diffWords', () => {
  it('finds nothing to change in identical text', () => {
    expect(diffWords('the dog is great', 'the  dog is great')).toEqual([{ kind: 'same', text: 'the dog is great' }])
  })

  it('marks inserted and removed words', () => {
    expect(diffWords('my dog goes to a groomer every two weeks', 'my dog goes to a groomer every Tuesday')).toEqual([
      { kind: 'same', text: 'my dog goes to a groomer every' },
      { kind: 'del', text: ' two weeks' },
      { kind: 'add', text: ' Tuesday' },
    ])
  })

  it('ignores case and punctuation changes, keeping the newer spelling', () => {
    expect(diffWords('Which, fair.', 'which fair!')).toEqual([{ kind: 'same', text: 'which fair!' }])
  })

  it('handles a moved sentence as a removal and an addition', () => {
    const chunks = diffWords('A B C. D E F.', 'D E F. A B C.')
    expect(diffCounts(chunks)).toEqual({ added: 3, removed: 3 })
    expect(chunks.filter(chunk => chunk.kind === 'same').map(chunk => chunk.text.trim()).join(' ')).toBe('D E F.')
  })

  it('handles empty sides', () => {
    expect(diffWords('', 'new words')).toEqual([{ kind: 'add', text: 'new words' }])
    expect(diffWords('old words', '')).toEqual([{ kind: 'del', text: 'old words' }])
  })
})

describe('line breaks and bullets', () => {
  it('keeps lines and shows bullet marks as bullets', () => {
    expect(diffWords('- Groomer\n  - Yelp', '- Groomer\n  - Yelp reviews')).toEqual([
      { kind: 'same', text: '• Groomer\n  • Yelp' },
      { kind: 'add', text: ' reviews' },
    ])
  })

  it('counts a new bullet line as added words, not punctuation', () => {
    expect(diffCounts(diffWords('- a b', '- a b\n- c d'))).toEqual({ added: 2, removed: 0 })
  })

  it('does not count bullets or line breaks as words', () => {
    expect(wordCount('- one two\n  - three\n\n\nfour')).toBe(4)
  })
})

describe('diffCounts and wordCount', () => {
  it('counts words', () => {
    expect(diffCounts([{ kind: 'add', text: 'a b' }, { kind: 'del', text: 'c' }, { kind: 'same', text: 'd e f' }])).toEqual({ added: 2, removed: 1 })
    expect(wordCount('  one two\nthree ')).toBe(3)
  })
})
