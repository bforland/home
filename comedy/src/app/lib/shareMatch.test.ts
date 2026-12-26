import { describe, expect, it } from 'vitest'
import { listPieces, matchSets, mergePrefills, type CandidateSet, type SharedPrefill, whenLabel } from './shareMatch'

const now = new Date('2026-12-16T09:00:00')
const set = (id: string, performedAt: string, extra: Partial<CandidateSet> = {}): CandidateSet =>
  ({ id, performed_at: new Date(performedAt).toISOString(), recorder_share_url: null, audio_path: null, transcript: null, ...extra })
const share = (extra: Partial<SharedPrefill> = {}): SharedPrefill =>
  ({ audio: null, audioTooLarge: false, audioUnsupported: null, transcript: null, recorderUrl: null, notes: null, ...extra })
const LINK = 'https://recorder.google.com/a'

describe('mergePrefills', () => {
  it('joins a link share and a later transcript share', () => {
    expect(mergePrefills([share({ recorderUrl: LINK, notes: 'Tap' }), share({ transcript: 'Hello' })]))
      .toEqual(share({ recorderUrl: LINK, transcript: 'Hello', notes: 'Tap' }))
  })
  it('keeps the newest of a piece shared twice', () => {
    expect(mergePrefills([share({ transcript: 'old' }), share({ transcript: 'new' })])?.transcript).toBe('new')
  })
  it('only reports too-large audio when no audio fits', () => {
    const audio = new File(['x'], 'a.m4a')
    expect(mergePrefills([share({ audioTooLarge: true }), share({ audio })])?.audioTooLarge).toBe(false)
    expect(mergePrefills([share({ audioTooLarge: true })])?.audioTooLarge).toBe(true)
    expect(mergePrefills([])).toBeNull()
  })
  it('only reports unusable audio when no usable audio came', () => {
    const audio = new File(['x'], 'a.m4a')
    expect(mergePrefills([share({ audioUnsupported: 'a.qta' }), share({ transcript: 'Hi' })])?.audioUnsupported).toBe('a.qta')
    expect(mergePrefills([share({ audioUnsupported: 'a.qta' }), share({ audio })])?.audioUnsupported).toBeNull()
  })
})

describe('matchSets', () => {
  it('offers recent sets missing what the share brings, newest first', () => {
    const sets = [set('old', '2026-12-01T20:00'), set('mon', '2026-12-14T20:00'), set('last', '2026-12-15T21:00'), set('full', '2026-12-15T19:00', { transcript: 'x' })]
    const { offers } = matchSets(sets, share({ transcript: 'Hello' }), now)
    expect(offers.map(match => [match.set.id, match.adds])).toEqual([['last', ['transcript']], ['mon', ['transcript']], ['old', ['transcript']]])
  })
  it('puts the set with the same Recorder link first and skips other recordings', () => {
    const sets = [set('same', '2026-12-14T20:00', { recorder_share_url: LINK }), set('other', '2026-12-15T21:00', { recorder_share_url: 'https://recorder.google.com/b' }), set('bare', '2026-12-15T22:00')]
    const { offers } = matchSets(sets, share({ recorderUrl: LINK, transcript: 'Hi' }), now)
    expect(offers.map(match => [match.set.id, match.adds, match.sameRecording])).toEqual([['same', ['transcript'], true], ['bare', ['transcript', 'link'], false]])
  })
  it('says when the recording is already on a set', () => {
    const sets = [set('done', '2026-12-15T21:00', { recorder_share_url: LINK, transcript: 'x' })]
    const result = matchSets(sets, share({ recorderUrl: LINK, transcript: 'x' }), now)
    expect(result.offers).toEqual([])
    expect(result.alreadyOn.map(match => match.set.id)).toEqual(['done'])
  })
  it('notes pieces the set already has, which are kept', () => {
    const { offers } = matchSets([set('s', '2026-12-15T21:00', { transcript: 'mine' })], share({ transcript: 'new', recorderUrl: LINK }), now)
    expect(offers[0]).toMatchObject({ adds: ['link'], kept: ['transcript'] })
  })
  it('looks back two months, not further', () => {
    const { offers } = matchSets([set('nov', '2026-11-01T20:00'), set('sep', '2026-09-01T20:00')], share({ recorderUrl: LINK }), now)
    expect(offers.map(match => match.set.id)).toEqual(['nov'])
  })
  it('includes a set later today but not one next week', () => {
    const { offers } = matchSets([set('tonight', '2026-12-16T20:00'), set('next', '2026-12-23T20:00')], share({ recorderUrl: LINK }), now)
    expect(offers.map(match => match.set.id)).toEqual(['tonight'])
  })
})

describe('labels', () => {
  it('lists pieces', () => {
    expect(listPieces(['transcript'])).toBe('transcript')
    expect(listPieces(['audio', 'transcript', 'link'])).toBe('audio, transcript and Recorder link')
  })
  it('names the day', () => {
    expect(whenLabel(new Date('2026-12-16T08:00').toISOString(), now)).toBe('Tonight')
    expect(whenLabel(new Date('2026-12-15T21:00').toISOString(), now)).toBe('Last night')
    expect(whenLabel(new Date('2026-12-12T21:00').toISOString(), now)).toMatch(/Dec/)
  })
})
