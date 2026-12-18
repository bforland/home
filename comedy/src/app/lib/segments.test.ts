import { describe, expect, it } from 'vitest'
import {
  breaksOf, colourSlots, mergeWithNext, normalize, nudge, planSave, reassign, segmentsFromVersions, sentenceStarts, splitAt, type Segment,
} from './segments'

const text = 'Hi Denver. So my dog has a groomer. She looks great. I flew here. TSA hated me. Fair. Thanks, goodnight!'
const at = (phrase: string) => text.indexOf(phrase)
const show = (segments: Segment[]) => segments.map(segment => `${segment.bitId ?? '-'}:${text.slice(segment.start, segment.end).trim()}`)

const dog: [number, number] = [at('So my dog'), at('She looks great.') + 'She looks great.'.length]
const tsa: [number, number] = [at('I flew'), at('Fair.') + 'Fair.'.length]
const base = segmentsFromVersions(text, [{ bit_id: 'dog', spans: [dog] }, { bit_id: 'tsa', spans: [tsa] }])

describe('segmentsFromVersions', () => {
  it('covers the transcript, filling gaps with "not a bit" and folding stray spaces', () => {
    expect(show(base)).toEqual([
      '-:Hi Denver.',
      'dog:So my dog has a groomer. She looks great.',
      'tsa:I flew here. TSA hated me. Fair.',
      '-:Thanks, goodnight!',
    ])
    expect(base[0].start).toBe(0)
    expect(base[base.length - 1].end).toBe(text.length)
  })

  it('treats a whole unsplit transcript as one stretch', () => {
    expect(segmentsFromVersions(text, [])).toEqual([{ start: 0, end: text.length, bitId: null }])
  })

  it('clips overlapping spans', () => {
    const overlapping = segmentsFromVersions(text, [{ bit_id: 'a', spans: [[0, 30]] }, { bit_id: 'b', spans: [[20, 50]] }])
    expect(overlapping.map(segment => [segment.start, segment.end])).toEqual([[0, 30], [30, 50], [50, text.length]])
  })
})

describe('sentenceStarts', () => {
  it('finds sentence and line starts inside a range', () => {
    expect(sentenceStarts('One. Two! Three?\nFour', 0, 21)).toEqual([5, 10, 17])
  })
})

describe('edits', () => {
  it('moves a boundary a sentence later and earlier', () => {
    expect(show(nudge(text, base, 1, 1))[1]).toBe('dog:So my dog has a groomer. She looks great. I flew here.')
    expect(show(nudge(text, base, 1, -1))[1]).toBe('dog:So my dog has a groomer.')
  })

  it('will not empty a stretch', () => {
    expect(nudge(text, base, 0, -1)).toBe(base)
  })

  it('splits a stretch, leaving the second part unassigned', () => {
    const split = splitAt(text, base, 2, at('Fair.'))
    expect(show(split).slice(2, 4)).toEqual(['tsa:I flew here. TSA hated me.', '-:Fair.'])
  })

  it('merges with the next stretch, keeping the upper bit', () => {
    expect(show(mergeWithNext(text, base, 0))[0]).toBe('-:Hi Denver. So my dog has a groomer. She looks great.'.replace('-:', 'dog:'))
    expect(show(mergeWithNext(text, base, 1))[1]).toBe('dog:So my dog has a groomer. She looks great. I flew here. TSA hated me. Fair.')
  })

  it('reassigns and merges neighbours that end up with the same bit', () => {
    const relabelled = reassign(text, base, 2, 'dog')
    expect(show(relabelled)).toEqual(['-:Hi Denver.', 'dog:So my dog has a groomer. She looks great. I flew here. TSA hated me. Fair.', '-:Thanks, goodnight!'])
  })

  it('normalize drops empty stretches', () => {
    expect(normalize(text, [{ start: 0, end: 0, bitId: 'x' }, { start: 0, end: 5, bitId: null }])).toEqual([{ start: 0, end: 5, bitId: null }])
  })
})

describe('planSave', () => {
  it('saves one version per bit and keeps the outline in step', () => {
    const after = reassign(text, base, 2, 'airport')
    const plan = planSave(text, base, after, [{ bit_id: 'dog', spans: [dog], needs_review: true }, { bit_id: 'tsa', spans: [tsa], needs_review: true }], new Set(['dog', 'tsa']))
    const spansOf = (bitId: string) => after.filter(segment => segment.bitId === bitId).map(segment => [segment.start, segment.end])
    expect(plan.versions).toEqual([
      { bit_id: 'dog', spans: spansOf('dog'), body: 'So my dog has a groomer. She looks great.', needs_review: true },
      { bit_id: 'airport', spans: spansOf('airport'), body: 'I flew here. TSA hated me. Fair.', needs_review: false },
    ])
    expect(plan.add).toEqual(['airport'])
    expect(plan.remove).toEqual(['tsa'])
  })

  it('joins callbacks in one version', () => {
    const callback = splitAt(text, base, 3, at('goodnight'))
    const withCallback = reassign(text, callback, 3, 'dog')
    const plan = planSave(text, base, withCallback, [], new Set(['dog', 'tsa']))
    expect(plan.versions.find(version => version.bit_id === 'dog')!.body).toBe('So my dog has a groomer. She looks great.\n\n…\n\nThanks,')
  })
})

describe('colourSlots', () => {
  it('numbers bits in order of appearance', () => {
    expect([...colourSlots(base)]).toEqual([['dog', 0], ['tsa', 1]])
  })
})

describe('unlabelled splits', () => {
  // The whole transcript split into four unlabelled stretches.
  const whole = segmentsFromVersions(text, [])
  const four = [at('So my dog'), at('I flew'), at('Thanks')].reduceRight((current, offset) => splitAt(text, current, 0, offset), whole)

  it('keeps every split when one stretch is labelled', () => {
    expect(show(four)).toEqual(['-:Hi Denver.', '-:So my dog has a groomer. She looks great.', '-:I flew here. TSA hated me. Fair.', '-:Thanks, goodnight!'])
    expect(show(reassign(text, four, 1, 'dog'))).toEqual(['-:Hi Denver.', 'dog:So my dog has a groomer. She looks great.', '-:I flew here. TSA hated me. Fair.', '-:Thanks, goodnight!'])
  })

  it('keeps them apart when a label is taken off or a boundary moves', () => {
    const labelled = reassign(text, four, 1, 'dog')
    expect(reassign(text, labelled, 1, null)).toHaveLength(4)
    expect(show(nudge(text, four, 2, -1)).slice(2)).toEqual(['-:I flew here. TSA hated me.', '-:Fair. Thanks, goodnight!'])
  })

  it('joins two only when merged', () => {
    expect(show(mergeWithNext(text, four, 2))).toEqual(['-:Hi Denver.', '-:So my dog has a groomer. She looks great.', '-:I flew here. TSA hated me. Fair. Thanks, goodnight!'])
  })

  it('saves the breaks between unlabelled stretches and restores them on load', () => {
    const labelled = reassign(text, four, 1, 'dog')
    const breaks = breaksOf(labelled)
    expect(breaks).toEqual([at('Thanks')])
    const versions = [{ bit_id: 'dog', spans: [[labelled[1].start, labelled[1].end] as [number, number]] }]
    expect(segmentsFromVersions(text, versions, breaks)).toEqual(labelled)
    expect(segmentsFromVersions(text, [], breaksOf(four))).toEqual(four)
  })

  it('ignores breaks that fall inside a labelled stretch', () => {
    expect(show(segmentsFromVersions(text, [{ bit_id: 'dog', spans: [dog] }], [at('She looks')]))[1]).toBe('dog:So my dog has a groomer. She looks great.')
  })
})
