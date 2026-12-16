// Server-side dedupe key for opportunities. The agent never supplies it.
const TWO_PART_SUFFIX_SECOND_LABELS = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu'])

export function registrableDomain(url: string): string {
  let hostname: string
  try { hostname = new URL(url).hostname.toLowerCase() } catch { return '' }
  const labels = hostname.replace(/\.$/, '').split('.').filter(Boolean)
  if (labels.length <= 2) return labels.join('.')
  const secondLevel = labels[labels.length - 2]
  const topLevel = labels[labels.length - 1]
  const takeThree = topLevel.length === 2 && TWO_PART_SUFFIX_SECOND_LABELS.has(secondLevel)
  return labels.slice(takeThree ? -3 : -2).join('.')
}

const YEAR_TOKEN = /^(19|20)\d{2}$/

export function normalizeTitle(title: string): string {
  const words = title.toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/\bcomedy festival\b/g, 'festival')
    .split(' ')
  return words.filter(word => word && !YEAR_TOKEN.test(word) && word !== 'the' && word !== 'annual').join(' ')
}

export interface FingerprintInput {
  title: string
  type?: string
  submission_url?: string | null
  source_urls?: string[]
  event_start?: string | null
  event_end?: string | null
  deadline?: string | null
}

function eventYear(input: FingerprintInput): string {
  for (const isoDate of [input.event_start, input.event_end]) {
    if (isoDate && /^\d{4}-/.test(isoDate)) return isoDate.slice(0, 4)
  }
  const titleYear = input.title.match(/\b(?:19|20)\d{2}\b/)
  if (titleYear) return titleYear[0]
  if (input.deadline && /^\d{4}-/.test(input.deadline)) return input.deadline.slice(0, 4)
  return 'unknown'
}

// Ongoing things (a weekly show, a producer, a club) are the same opportunity whatever date the
// scout saw next, so their key ignores dates.
const ONGOING_TYPES = new Set(['recurring_show', 'producer', 'booking'])

export function computeFingerprint(input: FingerprintInput): string {
  const url = input.submission_url || input.source_urls?.[0] || ''
  const period = input.type && ONGOING_TYPES.has(input.type) ? 'ongoing' : eventYear(input)
  return `${registrableDomain(url)}|${normalizeTitle(input.title)}|${period}`
}
