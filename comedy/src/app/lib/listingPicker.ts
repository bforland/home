import type { ListingRow } from './database'

export interface ListingWindow {
  hoursBefore?: number
  hoursAfter?: number
}

export function rankListingsForLogging(listings: ListingRow[], now: Date, { hoursBefore = 36, hoursAfter = 6 }: ListingWindow = {}): ListingRow[] {
  const nowMilliseconds = now.getTime()
  const earliest = nowMilliseconds - hoursBefore * 60 * 60 * 1000
  const latest = nowMilliseconds + hoursAfter * 60 * 60 * 1000
  return listings.filter((listing) => {
    const startsAt = new Date(listing.starts_at).getTime()
    return startsAt >= earliest && startsAt <= latest
  }).sort((first, second) => {
    const firstDistance = Math.abs(new Date(first.starts_at).getTime() - nowMilliseconds)
    const secondDistance = Math.abs(new Date(second.starts_at).getTime() - nowMilliseconds)
    return firstDistance - secondDistance || first.title.localeCompare(second.title)
  })
}

export function searchListings(listings: ListingRow[], query: string): ListingRow[] {
  const trimmedQuery = query.trim()
  if (!trimmedQuery) return listings
  const words = trimmedQuery.toLowerCase().split(/\s+/)
  return listings.filter((listing) => {
    const searchableText = [listing.title, listing.venue_name, listing.city].join(' ').toLowerCase()
    return words.every((word) => searchableText.includes(word))
  })
}
