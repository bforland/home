import { describe, expect, it, vi } from 'vitest'
import { buildPrompt, splitSet, versionsFromSegments, type SplitStore } from './splitSet'

const transcript = `Hello Denver! Anyone here from out of town? Nice. So my dog goes to a groomer now. She comes back with a better haircut than me. I flew here today. The TSA guy looked at me like I was the problem. Which, fair. Anyway, the dog's groomer has a Yelp page. Four hundred reviews.`
const DOG = '11111111-1111-1111-1111-111111111111'
const TSA = '22222222-2222-2222-2222-222222222222'
const OLD = '33333333-3333-3333-3333-333333333333'

const segments = [
  { bit_id: 'none', start_quote: 'Hello Denver anyone here', end_quote: 'out of town Nice', confidence: 'high' },
  { bit_id: DOG, start_quote: 'So my dog goes to', end_quote: 'better haircut than me', confidence: 'high' },
  { bit_id: TSA, start_quote: 'I flew here today', end_quote: 'the problem Which fair', confidence: 'high' },
  { bit_id: DOG, start_quote: "Anyway the dog's groomer", end_quote: 'Four hundred reviews', confidence: 'low' },
]

describe('versionsFromSegments', () => {
  it('cuts one version per bit, joins callbacks, and flags bits missing from the outline', () => {
    const { versions, addToOutline, notFound } = versionsFromSegments(transcript, segments, new Set([DOG, TSA]), new Set([DOG]))
    expect(notFound).toBe(0)
    expect(addToOutline).toEqual([TSA])
    const dog = versions.find(version => version.bit_id === DOG)!
    expect(dog.body).toBe("So my dog goes to a groomer now. She comes back with a better haircut than me.\n\n…\n\nAnyway, the dog's groomer has a Yelp page. Four hundred reviews.")
    expect(dog.spans).toHaveLength(2)
    expect(dog.needs_review).toBe(true)
    expect(versions.find(version => version.bit_id === TSA)!.needs_review).toBe(true)
  })

  it('drops unknown ids and quotes it cannot find', () => {
    const { versions, notFound } = versionsFromSegments(transcript, [
      { bit_id: 'made-up', start_quote: 'So my dog goes to', end_quote: 'better haircut than me', confidence: 'high' },
      { bit_id: TSA, start_quote: 'my landlord is a wizard', end_quote: 'Four hundred reviews', confidence: 'high' },
    ], new Set([DOG, TSA]), new Set([DOG, TSA]))
    expect(versions).toEqual([])
    expect(notFound).toBe(2)
  })
})

describe('buildPrompt', () => {
  it('includes the outline, the rest of the library, openings and the transcript', () => {
    const prompt = buildPrompt(transcript,
      [{ bit_id: DOG, title: 'Dog groomer', sub_bits: ['Yelp reviews'] }],
      [{ bit_id: DOG, title: 'Dog groomer', sub_bits: ['Yelp reviews'], opening: 'So my dog goes to a groomer' },
        { bit_id: OLD, title: 'Colorado weather', sub_bits: [], opening: null }])
    expect(prompt).toContain(`- id ${DOG}: Dog groomer (sub-bits: Yelp reviews)`)
    expect(prompt.split('<library>')[1].split('</library>')[0]).toContain(`- id ${OLD}: Colorado weather`)
    expect(prompt.split('<library>')[1].split('</library>')[0]).not.toContain(DOG)
    expect(prompt).toContain(`- id ${DOG}: So my dog goes to a groomer`)
    expect(prompt).toContain(transcript)
  })
})

function store(overrides: Partial<SplitStore> = {}): SplitStore {
  return {
    getSet: vi.fn(async () => ({ id: 'set', transcript, bits_split_hash: 'old' })),
    getSplitHash: vi.fn(async () => 'new'),
    getOutline: vi.fn(async () => [{ bit_id: DOG, title: 'Dog groomer', sub_bits: [] }]),
    getLibrary: vi.fn(async () => [{ bit_id: DOG, title: 'Dog groomer', sub_bits: [], opening: null }, { bit_id: TSA, title: 'Airport', sub_bits: [], opening: null }]),
    applySplit: vi.fn(async () => undefined),
    recordError: vi.fn(async () => undefined),
    ...overrides,
  }
}

describe('splitSet', () => {
  it('splits and saves', async () => {
    const db = store()
    const ask = vi.fn(async () => segments)
    const result = await splitSet('set', {}, db, ask)
    expect(result).toEqual({ status: 'split', versions: 2, needs_review: 2, added_to_outline: 1, not_found: 0 })
    expect(db.applySplit).toHaveBeenCalledWith('set', expect.any(Array), [TSA])
  })

  it('skips without calling Claude when nothing changed', async () => {
    const ask = vi.fn(async () => segments)
    expect(await splitSet('set', {}, store({ getSplitHash: vi.fn(async () => 'old') }), ask)).toEqual({ status: 'skipped', reason: 'unchanged' })
    expect(ask).not.toHaveBeenCalled()
  })

  it('runs anyway when forced', async () => {
    const ask = vi.fn(async () => segments)
    await splitSet('set', { force: true }, store({ getSplitHash: vi.fn(async () => 'old') }), ask)
    expect(ask).toHaveBeenCalledOnce()
  })

  it('skips sets without a transcript or an outline', async () => {
    const ask = vi.fn(async () => segments)
    expect(await splitSet('set', {}, store({ getSet: vi.fn(async () => ({ id: 'set', transcript: ' ', bits_split_hash: null })) }), ask))
      .toEqual({ status: 'skipped', reason: 'no_transcript' })
    expect(await splitSet('set', {}, store({ getOutline: vi.fn(async () => []) }), ask))
      .toEqual({ status: 'skipped', reason: 'no_outline' })
    expect(ask).not.toHaveBeenCalled()
  })

  it('records the error when Claude fails', async () => {
    const db = store()
    await expect(splitSet('set', {}, db, vi.fn(async () => { throw new Error('overloaded') }))).rejects.toThrow('overloaded')
    expect(db.recordError).toHaveBeenCalledWith('set', 'overloaded')
    expect(db.applySplit).not.toHaveBeenCalled()
  })
})
