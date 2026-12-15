export type SetKind = 'open_mic' | 'show' | 'showcase' | 'other'

export interface ListingRow {
  source: 'denverstandup'
  source_occurrence_id: string
  source_series_id: string | null
  source_series_slug: string | null
  source_venue_id: string | null
  title: string
  kind: SetKind
  starts_at: string
  venue_name: string | null
  address: string | null
  city: string | null
  state: string | null
  postal_code: string | null
  organization: string | null
  source_url: string | null
  latitude: number | null
  longitude: number | null
}

export interface ParseResult {
  listings: ListingRow[]
  tagsSeen: number
  skippedCount: number
}

export const DENVERSTANDUP_HOMEPAGE_URL = 'https://denverstandup.com/'

export function decodeHtmlEntities(text: string): string {
  const namedEntities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, entityName: string) => {
    if (!entityName.startsWith('#')) return namedEntities[entityName.toLowerCase()] ?? entity
    const isHexadecimal = entityName[1].toLowerCase() === 'x'
    const codePoint = Number.parseInt(entityName.slice(isHexadecimal ? 2 : 1), isHexadecimal ? 16 : 10)
    return codePoint >= 0 && codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)
      ? String.fromCodePoint(codePoint)
      : entity
  })
}

export function parseDenverStandupListings(homepageHtml: string): ParseResult {
  const listingsByOccurrenceId = new Map<string, ListingRow>()
  let tagsSeen = 0
  let skippedCount = 0
  const startTags = homepageHtml.matchAll(/<[a-z][\w:-]*\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)
  for (const [startTag] of startTags) {
    const attributes: Record<string, string> = {}
    for (const attribute of startTag.matchAll(/([^\s=<>"']+)\s*=\s*"([^"]*)"/g)) {
      attributes[attribute[1]] = decodeHtmlEntities(attribute[2]).trim()
    }
    if (!Object.hasOwn(attributes, 'data-event-occurrence-id')) continue
    tagsSeen += 1
    const attributeValue = (name: string): string | null => attributes[`data-event-${name}`] || null
    const occurrenceId = attributeValue('occurrence-id')
    const title = attributeValue('title')
    const startsAt = new Date(attributeValue('start-iso') ?? '')
    if (!occurrenceId || !title || !Number.isFinite(startsAt.getTime())) {
      skippedCount += 1
      continue
    }
    const rawKind = attributeValue('kind')
    const kind: SetKind = rawKind === 'open_mic' || rawKind === 'show' || rawKind === 'showcase' ? rawKind : 'other'
    const latitude = Number.parseFloat(attributeValue('lat') ?? '')
    const longitude = Number.parseFloat(attributeValue('lng') ?? '')
    const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
    const correctionAction = attributeValue('correction-action')
    const listing: ListingRow = {
      source: 'denverstandup',
      source_occurrence_id: occurrenceId,
      source_series_id: attributeValue('series-id'),
      source_series_slug: attributeValue('series-slug'),
      source_venue_id: attributeValue('venue-id'),
      title,
      kind,
      starts_at: startsAt.toISOString(),
      venue_name: attributeValue('venue'),
      address: attributeValue('address'),
      city: attributeValue('city'),
      state: attributeValue('state'),
      postal_code: attributeValue('postal-code'),
      organization: attributeValue('organization'),
      source_url: correctionAction && /^\/events\/[^/?#]+\/[^/?#]+\/reports$/.test(correctionAction)
        ? `https://denverstandup.com${correctionAction.slice(0, -'/reports'.length)}` : null,
      latitude: hasCoordinates ? latitude : null,
      longitude: hasCoordinates ? longitude : null,
    }
    const existingListing = listingsByOccurrenceId.get(occurrenceId)
    if (existingListing) {
      listingsByOccurrenceId.set(occurrenceId, Object.fromEntries(
        Object.entries(existingListing).map(([field, value]) => [field, value ?? listing[field as keyof ListingRow]]),
      ) as unknown as ListingRow)
    } else {
      listingsByOccurrenceId.set(occurrenceId, listing)
    }
  }
  const listings = [...listingsByOccurrenceId.values()].sort((firstListing, secondListing) =>
    firstListing.starts_at.localeCompare(secondListing.starts_at)
      || firstListing.source_occurrence_id.localeCompare(secondListing.source_occurrence_id))
  return { listings, tagsSeen, skippedCount }
}
