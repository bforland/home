import type { ContactMethod, OpportunityRow, OpportunityStatus, OpportunityType } from './database'

export type OpportunityTab = 'new' | 'interested' | 'applied' | 'archive'
export const opportunityTabs: { id: OpportunityTab; label: string; statuses: OpportunityStatus[] }[] = [
  { id: 'new', label: 'New', statuses: ['new'] },
  { id: 'interested', label: 'Interested', statuses: ['interested'] },
  { id: 'applied', label: 'Applied', statuses: ['applied', 'accepted'] },
  { id: 'archive', label: 'Archive', statuses: ['dismissed', 'expired', 'rejected'] },
]

export function inTab(row: Pick<OpportunityRow, 'status'>, tab: OpportunityTab) {
  return opportunityTabs.find(entry => entry.id === tab)!.statuses.includes(row.status)
}

export type OpportunitySort = 'deadline' | 'date' | 'distance' | 'cost'
export const opportunitySorts: { id: OpportunitySort; label: string }[] = [
  { id: 'deadline', label: 'Deadline' },
  { id: 'date', label: 'Date' },
  { id: 'distance', label: 'Distance' },
  { id: 'cost', label: 'Cost' },
]

// Miles written into the location text, such as "Boulder, CO (28 mi)". The scout used to put them
// there; it's now only a fallback for a row that has no distance_miles.
export function milesInText(location: string | null): number | null {
  const match = location?.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:mi|miles?)\b/i)
  return match ? Number(match[1].replaceAll(',', '')) : null
}

// Driving miles from the home city: the scout's distance_miles, else any miles in the location text.
export function opportunityMiles(row: Pick<OpportunityRow, 'distance_miles' | 'location'>): number | null {
  if (row.distance_miles !== null && row.distance_miles !== undefined) return Number(row.distance_miles)
  return milesInText(row.location)
}

// The place on a card: the location, with the miles added when the text doesn't already carry them.
export function placeLabel(row: Pick<OpportunityRow, 'distance_miles' | 'location'>): string | null {
  const miles = opportunityMiles(row)
  if (miles === null || milesInText(row.location) !== null) return row.location
  return row.location ? `${row.location} (${miles} mi)` : `${miles} mi`
}

type Sortable = Pick<OpportunityRow, 'deadline' | 'fit_score' | 'event_start' | 'event_end' | 'location' | 'distance_miles' | 'fee_usd'>

// Ascending, with missing values last.
function compareNullable<V extends string | number>(a: V | null, b: V | null) {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a < b ? -1 : 1
}

const sortKey: Record<OpportunitySort, (row: Sortable) => string | number | null> = {
  deadline: row => row.deadline,
  date: row => row.event_start ?? row.event_end ?? row.deadline, // the date the collapsed card shows
  distance: row => opportunityMiles(row),
  cost: row => row.fee_usd,
}

// By the chosen key ascending (missing values last), then fit score descending.
export function sortOpportunities<T extends Sortable>(rows: T[], sort: OpportunitySort = 'deadline'): T[] {
  const key = sortKey[sort]
  return [...rows].sort((a, b) => compareNullable(key(a), key(b)) || (b.fit_score ?? -1) - (a.fit_score ?? -1))
}

// The one date line shown on a collapsed card.
export function opportunityDate(row: Pick<OpportunityRow, 'type' | 'event_start' | 'event_end' | 'deadline' | 'recurrence'>) {
  const { event_start: start, event_end: end } = row
  if (start && end && start !== end) return `${start} to ${end}`
  if (start ?? end) return (start ?? end)!
  if (isOngoing(row.type)) return row.recurrence ?? 'Ongoing'
  return row.deadline ? `Deadline ${row.deadline}` : 'Dates not listed'
}

// The active sort's value for a collapsed card, or null when the date line already shows it.
export function sortValue(row: Sortable & Pick<OpportunityRow, 'type' | 'recurrence'>, sort: OpportunitySort): string | null {
  if (sort === 'distance') { const miles = opportunityMiles(row); return miles === null ? 'Distance unknown' : `${miles} mi` }
  if (sort === 'cost') return row.fee_usd === null ? 'Fee unknown' : row.fee_usd === 0 ? 'Free' : `$${row.fee_usd}`
  if (sort === 'deadline') {
    if (!row.deadline && isOngoing(row.type)) return null
    const text = row.deadline ? `Deadline ${row.deadline}` : 'No deadline'
    return opportunityDate(row) === text ? null : text
  }
  return null
}

export function daysUntil(isoDate: string, today: string) {
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}

export function localToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver' }).format(now)
}

export function deadlineCountdown(deadline: string | null, today: string) {
  if (!deadline) return { text: 'No deadline listed', urgent: false }
  const days = daysUntil(deadline, today)
  if (days < 0) return { text: `Closed ${-days} day${days === -1 ? '' : 's'} ago`, urgent: false }
  if (days === 0) return { text: 'Due today', urgent: true }
  return { text: `${days} day${days === 1 ? '' : 's'} left`, urgent: days < 7 }
}

export const dismissReasons = ['Not a fit', 'Too far / too expensive', 'Fee too high', 'Material mismatch', 'Already know about it', 'Other'] as const

// Category filter, in the order shown. Labels are plural for the filter, singular for the card chip.
export const opportunityCategories: { type: OpportunityType; label: string; chip: string }[] = [
  { type: 'festival', label: 'Festivals', chip: 'Festival' },
  { type: 'recurring_show', label: 'Recurring shows', chip: 'Recurring show' },
  { type: 'producer', label: 'Producers', chip: 'Producer' },
  { type: 'booking', label: 'Clubs & theaters', chip: 'Club / theater' },
  { type: 'contest', label: 'Contests', chip: 'Contest' },
  { type: 'showcase', label: 'Showcases', chip: 'Showcase' },
  { type: 'branded_open_call', label: 'Open calls', chip: 'Open call' },
  { type: 'college', label: 'College', chip: 'College' },
  { type: 'other', label: 'Other', chip: 'Other' },
]
export const categoryChip = (type: OpportunityType) => opportunityCategories.find(entry => entry.type === type)?.chip ?? type
export const isOngoing = (type: OpportunityType) => type === 'recurring_show' || type === 'producer' || type === 'booking'

const contactMethodLabels: Record<ContactMethod, string> = {
  email: 'Email', instagram: 'Instagram', form: 'Contact form', website: 'Website', facebook: 'Facebook', phone: 'Phone', in_person: 'In person', other: 'Other',
}

// A link for a contact when one is safe to build: https URLs, email addresses and Instagram handles.
export function contactLink(method: ContactMethod | null, detail: string | null): { label: string; href: string | null } | null {
  if (!detail) return null
  const label = method ? `${contactMethodLabels[method]}: ${detail}` : detail
  if (/^https:\/\/\S+$/.test(detail)) return { label, href: detail }
  if (method === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(detail)) return { label, href: `mailto:${detail}` }
  const handle = detail.match(/^@([A-Za-z0-9._]{1,30})$/)?.[1]
  if (method === 'instagram' && handle) return { label, href: `https://www.instagram.com/${handle}/` }
  return { label, href: null }
}
