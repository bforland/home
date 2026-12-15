import { describe, expect, it } from 'vitest'
import type { ListingRow, SetRow } from './database'
import {
  draftFromListing, draftFromSet, draftToSetPayload, emptySetDraft,
  fromDatetimeLocalValue, toDatetimeLocalValue, validateSetDraft,
} from './setForm'
import type { SetDraft } from './setForm'

process.env.TZ = 'America/Denver'

const now = new Date('2026-12-15T19:34:56Z')

function validDraft(): SetDraft {
  return {
    kind: 'open_mic', performedAtLocal: '2026-12-15T12:34', venueId: '', venueName: 'Blue Room',
    listingId: null, slotMinutes: '', stageMinutes: '', rating: '', crowdSize: '', notes: '',
    recorderShareUrl: '', transcript: '',
  }
}

const setRow: SetRow = {
  id: 'set-id', owner_id: 'owner-id', venue_id: 'venue-id', listing_id: 42,
  kind: 'showcase', performed_at: now.toISOString(), slot_minutes: 5.5, stage_minutes: 0,
  rating: 4, crowd_size: 0, notes: 'Notes', recorder_share_url: 'https://recorder.google.com/share/abc',
  audio_path: 'owner-id/set-id.m4a', transcript: 'Transcript', is_public: false, ticket_url: null,
  created_at: now.toISOString(), updated_at: now.toISOString(),
}

const listing: ListingRow = {
  id: 42, source: 'denverstandup', source_occurrence_id: '42', source_series_id: null,
  source_series_slug: null, source_venue_id: null, title: 'Late Laughs', kind: 'showcase',
  starts_at: now.toISOString(), venue_name: 'Blue Room', address: null, city: 'Denver',
  state: 'CO', postal_code: null, organization: null, source_url: null, latitude: null,
  longitude: null, first_seen_at: now.toISOString(), last_seen_at: now.toISOString(),
}

describe('local datetime conversion', () => {
  it('converts ISO to local minutes and back with the Denver offset', () => {
    expect(toDatetimeLocalValue('2026-12-15T19:34:56Z')).toBe('2026-12-15T12:34')
    expect(fromDatetimeLocalValue('2026-12-15T12:34')).toBe('2026-12-15T19:34:00.000Z')
  })

  it('applies the correct offset on both sides of the spring DST boundary', () => {
    expect(toDatetimeLocalValue('2026-03-08T08:59:00Z')).toBe('2026-03-08T01:59')
    expect(toDatetimeLocalValue('2026-03-08T09:00:00Z')).toBe('2026-03-08T03:00')
    expect(fromDatetimeLocalValue('2026-03-08T01:59')).toBe('2026-03-08T08:59:00.000Z')
    expect(fromDatetimeLocalValue('2026-03-08T03:00')).toBe('2026-03-08T09:00:00.000Z')
  })

  it.each(['', 'invalid', '2026-02-30T12:00', '2026-03-08T02:30', '2026-12-15'])('rejects invalid local datetime %j', (value) => {
    expect(() => fromDatetimeLocalValue(value)).toThrow()
  })

  it('rejects an invalid ISO value', () => {
    expect(() => toDatetimeLocalValue('invalid')).toThrow()
  })
})

describe('set draft creation', () => {
  it('creates an empty open-mic draft at the supplied local time', () => {
    expect(emptySetDraft(now)).toEqual({ ...validDraft(), venueName: '' })
  })

  it('prefills listing kind, time, venue and identity without mutating the listing', () => {
    expect(draftFromListing(listing, 'venue-id')).toEqual({
      ...validDraft(), kind: 'showcase', venueId: 'venue-id', listingId: 42,
    })
    expect(draftFromListing({ ...listing, venue_name: null }, 'venue-id').venueName).toBe('Late Laughs')
    expect(listing.venue_name).toBe('Blue Room')
  })

  it('maps all editable set fields, preserving numeric zeros', () => {
    expect(draftFromSet(setRow, 'Blue Room')).toEqual({
      ...validDraft(), kind: 'showcase', venueId: 'venue-id', listingId: 42,
      slotMinutes: '5.5', stageMinutes: '0', rating: '4', crowdSize: '0', notes: 'Notes',
      recorderShareUrl: 'https://recorder.google.com/share/abc', transcript: 'Transcript',
    })
  })

  it('maps nullable database fields to empty inputs', () => {
    expect(draftFromSet({ ...setRow, venue_id: null, listing_id: null, slot_minutes: null,
      stage_minutes: null, rating: null, crowd_size: null, notes: null,
      recorder_share_url: null, transcript: null }, '')).toEqual({
      ...validDraft(), kind: 'showcase', venueName: '',
    })
  })
})

describe('validateSetDraft', () => {
  it('accepts empty optional fields and either a venue id or a trimmed name', () => {
    expect(validateSetDraft(validDraft())).toEqual({})
    expect(validateSetDraft({ ...validDraft(), venueId: 'venue-id', venueName: '' })).toEqual({})
    expect(validateSetDraft({ ...validDraft(), slotMinutes: '0.5', stageMinutes: '0',
      rating: '5', crowdSize: '0', recorderShareUrl: ' https://recorder.google.com/share/abc ' })).toEqual({})
    expect(validateSetDraft({ ...validDraft(), rating: '1' })).toEqual({})
  })

  it.each([
    ['performedAtLocal', ''], ['performedAtLocal', 'invalid'], ['performedAtLocal', '2026-02-30T12:00'],
    ['performedAtLocal', '2026-03-08T02:30'], ['slotMinutes', '0'], ['slotMinutes', '-1'],
    ['slotMinutes', '5oops'], ['slotMinutes', 'Infinity'], ['stageMinutes', '-0.5'],
    ['stageMinutes', 'NaN'], ['rating', '0'], ['rating', '6'], ['rating', '2.5'],
    ['crowdSize', '-1'], ['crowdSize', '1.5'], ['crowdSize', 'many'],
    ['recorderShareUrl', 'http://recorder.google.com/share/abc'],
    ['recorderShareUrl', 'https://other.test/share/abc'], ['venueName', '  '],
  ] as const)('reports an error for %s = %j', (field, value) => {
    expect(validateSetDraft({ ...validDraft(), [field]: value })[field]).toEqual(expect.any(String))
  })

  it('returns all errors together and does not mutate the draft', () => {
    const draft = { ...validDraft(), venueName: '', stageMinutes: '-1', rating: '9' }
    expect(Object.keys(validateSetDraft(draft)).sort()).toEqual(['rating', 'stageMinutes', 'venueName'])
    expect(draft.stageMinutes).toBe('-1')
  })
})

describe('draftToSetPayload', () => {
  it('converts empty optional fields to null and omits protected and non-form columns', () => {
    expect(draftToSetPayload(validDraft())).toEqual({
      kind: 'open_mic', performed_at: '2026-12-15T19:34:00.000Z', venue_id: null,
      listing_id: null, slot_minutes: null, stage_minutes: null, rating: null,
      crowd_size: null, notes: null, recorder_share_url: null, transcript: null,
    })
  })

  it('parses numbers, trims strings and normalizes the Recorder URL', () => {
    expect(draftToSetPayload({ ...validDraft(), venueId: ' venue-id ', listingId: 42,
      slotMinutes: ' 5.5 ', stageMinutes: '0', rating: '4', crowdSize: '0', notes: ' Notes ',
      transcript: ' Transcript\n', recorderShareUrl: ' https://RECORDER.google.com/share/abc ' })).toEqual({
      kind: 'open_mic', performed_at: '2026-12-15T19:34:00.000Z', venue_id: 'venue-id',
      listing_id: 42, slot_minutes: 5.5, stage_minutes: 0, rating: 4, crowd_size: 0,
      notes: 'Notes', recorder_share_url: 'https://recorder.google.com/share/abc', transcript: 'Transcript',
    })
  })

  it('treats whitespace-only optional inputs as null', () => {
    expect(draftToSetPayload({ ...validDraft(), slotMinutes: ' ', stageMinutes: '\t',
      rating: ' ', crowdSize: ' ', notes: ' \n', recorderShareUrl: ' ', transcript: ' ' }))
      .toEqual(draftToSetPayload(validDraft()))
  })
})
