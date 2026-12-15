import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeHtmlEntities, DENVERSTANDUP_HOMEPAGE_URL, parseDenverStandupListings } from './denverstandup'

const sampleHtml = readFileSync(new URL('./__fixtures__/denverstandup-sample.html', import.meta.url), 'utf8')

describe('decodeHtmlEntities', () => {
  it('decodes named, decimal and hexadecimal entities without changing unknown entities', () => {
    expect(decodeHtmlEntities('&amp; &lt; &gt; &quot; &#39; &apos; &#65; &#x1F642; &#X42; &unknown;')).toBe('& < > " \' \' A 🙂 B &unknown;')
    expect(decodeHtmlEntities('&#99999999; &#xD800; &amp;lt;')).toBe('&#99999999; &#xD800; &lt;')
  })
})

describe('parseDenverStandupListings', () => {
  it('counts tags and invalid records exactly and sorts by ISO time then occurrence id', () => {
    const result = parseDenverStandupListings(sampleHtml)
    expect(DENVERSTANDUP_HOMEPAGE_URL).toBe('https://denverstandup.com/')
    expect(result.tagsSeen).toBe(9)
    expect(result.skippedCount).toBe(3)
    expect(result.listings.map(listing => listing.source_occurrence_id)).toEqual(['30', '40', '10', '20', '70'])
  })

  it('maps and decodes the full attribute set and constructs only safe source URLs', () => {
    const listing = parseDenverStandupListings(sampleHtml).listings.find(listing => listing.source_occurrence_id === '20')
    expect(listing).toEqual({
      source: 'denverstandup', source_occurrence_id: '20', source_series_id: '3',
      source_series_slug: 'friends-late', source_venue_id: '7',
      title: 'Joe\'s & Friends "Late" Show', kind: 'showcase', starts_at: '2026-12-16T05:00:00.000Z',
      venue_name: 'Imaginary Barrel', address: '123 Fiction St', city: 'Denver', state: 'CO',
      postal_code: '80205', organization: 'Imaginary & Co', latitude: 39.76, longitude: -104.98,
      source_url: 'https://denverstandup.com/events/friends-late/20261215t2200',
    })
  })

  it('merges the first non-null field across article and button duplicates', () => {
    const listing = parseDenverStandupListings(sampleHtml).listings.find(listing => listing.source_occurrence_id === '10')
    expect(listing).toMatchObject({ title: 'Combined Copies', kind: 'show', venue_name: 'First Venue',
      starts_at: '2026-12-16T02:00:00.000Z', source_series_id: '15', source_series_slug: 'combined',
      organization: 'Combined Crew', latitude: 39.7, longitude: -105.1 })
  })

  it('normalizes missing values, unknown kinds, coordinate pairs and malformed URLs', () => {
    const listings = parseDenverStandupListings(sampleHtml).listings
    expect(listings.find(listing => listing.source_occurrence_id === '30')).toMatchObject({ kind: 'open_mic', address: null, latitude: null, longitude: null })
    expect(listings.find(listing => listing.source_occurrence_id === '40')).toMatchObject({ kind: 'other', latitude: null, longitude: null, source_url: null })
    expect(listings.find(listing => listing.source_occurrence_id === '70')).toMatchObject({ kind: 'other', latitude: null, longitude: null, source_url: null, starts_at: '2026-12-16T05:00:00.000Z' })
    expect(parseDenverStandupListings('<div data-map-title="pin"></div>')).toEqual({ listings: [], tagsSeen: 0, skippedCount: 0 })
  })
})
