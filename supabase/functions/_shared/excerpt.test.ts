import { describe, expect, it } from 'vitest'
import { findPassage, openingWords, sliceSpans, words } from './excerpt'

const transcript = `Hi, how's everybody doing? Great. So my dog goes to a groomer now. She comes back with a better haircut than me. Anyway, I flew here. The TSA guy looked at me like I was the problem. Which, fair! Back to the dog: she's doing great.`

describe('findPassage', () => {
  const all = words(transcript)

  it('cuts the exact text between two quotes', () => {
    const match = findPassage(transcript, all, 'So my dog goes to a groomer', 'better haircut than me', 0)
    expect(match && transcript.slice(...match.span)).toBe('So my dog goes to a groomer now. She comes back with a better haircut than me.')
  })

  it('ignores case, punctuation and spacing', () => {
    const match = findPassage(transcript, all, 'the tsa  GUY looked', 'which fair', 0)
    expect(match && transcript.slice(...match.span)).toBe('The TSA guy looked at me like I was the problem. Which, fair!')
  })

  it('treats curly and straight apostrophes alike', () => {
    const match = findPassage(transcript, all, 'Hi how’s everybody', 'doing great', 0)
    expect(match && transcript.slice(...match.span)).toBe("Hi, how's everybody doing? Great.")
  })

  it('tolerates a misheard word at the far edge of a quote', () => {
    const match = findPassage(transcript, all, 'So my dog goes to a groomer now', 'better haircut than you', 0)
    expect(match && transcript.slice(...match.span)).toBe('So my dog goes to a groomer now. She comes back with a better haircut than')
  })

  it('searches from the given word, so a repeated phrase matches the later one', () => {
    const first = findPassage(transcript, all, 'doing', 'great', 0)
    expect(first && transcript.slice(...first.span)).toBe('doing? Great.')
    const later = findPassage(transcript, all, 'doing', 'great', first!.nextWord)
    expect(later && transcript.slice(...later.span)).toBe('doing great.')
  })

  it('returns null when a quote is not in the transcript', () => {
    expect(findPassage(transcript, all, 'my landlord is a wizard', 'doing great', 0)).toBeNull()
  })

  it('returns null when the end quote comes before the start quote', () => {
    expect(findPassage(transcript, all, 'The TSA guy looked', 'my dog goes to', 0)).toBeNull()
  })
})

describe('sliceSpans and openingWords', () => {
  it('joins callback spans with an ellipsis', () => {
    expect(sliceSpans('abc def ghi', [[0, 3], [8, 11]])).toBe('abc\n\n…\n\nghi')
  })

  it('keeps the first words of a version', () => {
    expect(openingWords('one two, three four five', 3)).toBe('one two, three …')
    expect(openingWords('short one', 3)).toBe('short one')
  })
})
