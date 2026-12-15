import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseDenverStandupListings } from './denverstandup'

describe.skipIf(!process.env.DENVERSTANDUP_HTML)('saved denverstandup.com homepage smoke test', () => {
  it('parses the real markup with unique ids, valid fields and safe source URLs', () => {
    const homepageHtml = readFileSync(process.env.DENVERSTANDUP_HTML!, 'utf8')
    const { listings, tagsSeen, skippedCount } = parseDenverStandupListings(homepageHtml)
    const sourceUrlCount = listings.filter(listing => listing.source_url !== null).length
    console.log({ tagsSeen, listingsParsed: listings.length, skippedCount, sourceUrlCount })
    expect(listings.length).toBeGreaterThan(4000)
    expect(new Set(listings.map(listing => listing.source_occurrence_id)).size).toBe(listings.length)
    for (const listing of listings) {
      expect(new Date(listing.starts_at).toISOString()).toBe(listing.starts_at)
      expect(['open_mic', 'show', 'showcase', 'other']).toContain(listing.kind)
    }
    expect(sourceUrlCount / listings.length).toBeGreaterThanOrEqual(0.9)
    expect(skippedCount / tagsSeen).toBeLessThan(0.01)
  })
})
