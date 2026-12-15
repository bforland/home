import { describe, expect, it } from 'vitest'
import type { ListingRow } from './database'
import { orderSearchResults, rankListingsForLogging, searchListings } from './listingPicker'

function listing(id: number, title: string, startsAt: string, venueName: string | null = null, city: string | null = null): ListingRow {
  return {
    id, title, starts_at: startsAt, venue_name: venueName, city,
    source: 'denverstandup', source_occurrence_id: String(id), source_series_id: null,
    source_series_slug: null, source_venue_id: null, kind: 'open_mic', address: null,
    state: null, postal_code: null, organization: null, source_url: null, latitude: null,
    longitude: null, first_seen_at: startsAt, last_seen_at: startsAt,
  }
}

const now = new Date('2026-12-15T18:00:00Z')

describe('rankListingsForLogging', () => {
  it('uses inclusive default boundaries and sorts by absolute distance then title without mutation', () => {
    const listings = [
      listing(1, 'Before window', '2026-12-14T05:59:59Z'),
      listing(2, 'Start boundary', '2026-12-14T06:00:00Z'),
      listing(3, 'Zulu', '2026-12-15T17:00:00Z'),
      listing(4, 'Alpha', '2026-12-15T19:00:00Z'),
      listing(5, 'Right now', now.toISOString()),
      listing(6, 'End boundary', '2026-12-16T00:00:00Z'),
      listing(7, 'After window', '2026-12-16T00:00:01Z'),
      listing(8, 'Invalid', 'not a date'),
    ]
    const original = [...listings]
    expect(rankListingsForLogging(listings, now).map((row) => row.id)).toEqual([5, 4, 3, 6, 2])
    expect(listings).toEqual(original)
  })

  it('honors custom and zero-length windows', () => {
    const listings = [
      listing(1, 'Past', '2026-12-15T17:00:00Z'),
      listing(2, 'Now', now.toISOString()),
      listing(3, 'Future', '2026-12-15T19:00:00Z'),
    ]
    expect(rankListingsForLogging(listings, now, { hoursBefore: 0, hoursAfter: 1 }).map((row) => row.id))
      .toEqual([2, 3])
    expect(rankListingsForLogging(listings, now, { hoursBefore: 0, hoursAfter: 0 })).toEqual([listings[1]])
    expect(rankListingsForLogging([], now)).toEqual([])
  })
})

describe('searchListings', () => {
  const listings = [
    listing(1, 'Late Laughs', now.toISOString(), 'Blue Room', 'Denver'),
    listing(2, 'Early Laughs', now.toISOString(), 'Red Room', 'Boulder'),
    listing(3, 'Solo', now.toISOString()),
  ]

  it('returns the same array for a blank query', () => {
    expect(searchListings(listings, ' \n\t ')).toBe(listings)
  })

  it('requires every word across title, venue and city, ignoring case and extra whitespace', () => {
    expect(searchListings(listings, ' DENVER \t blue\nLAUGHS ')).toEqual([listings[0]])
    expect(searchListings(listings, 'laughs room')).toEqual(listings.slice(0, 2))
    expect(searchListings(listings, 'late boulder')).toEqual([])
    expect(searchListings(listings, 'solo')).toEqual([listings[2]])
    expect(searchListings([], 'laughs')).toEqual([])
  })
})

describe('orderSearchResults', () => {
  it('puts the most recent mic first, then older ones, then upcoming ones soonest first', () => {
    const results = orderSearchResults([
      listing(1, 'A month ago', '2026-11-15T03:00:00Z'),
      listing(2, 'Next week', '2026-12-21T03:00:00Z'),
      listing(3, 'Last night', '2026-12-15T03:00:00Z'),
      listing(4, 'Tomorrow', '2026-12-17T03:00:00Z'),
      listing(5, 'Last week', '2026-12-08T03:00:00Z'),
      listing(6, 'Tonight', '2026-12-15T23:30:00Z'),
    ], now)
    expect(results.map(result => result.title)).toEqual(['Tonight', 'Last night', 'Last week', 'A month ago', 'Tomorrow', 'Next week'])
  })

  it('returns an empty list unchanged', () => {
    expect(orderSearchResults([], now)).toEqual([])
  })
})
