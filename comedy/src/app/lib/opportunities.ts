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

// Deadline ascending (no deadline last), then fit score descending.
export function sortOpportunities<T extends Pick<OpportunityRow, 'deadline' | 'fit_score'>>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    if (a.deadline !== b.deadline) {
      if (!a.deadline) return 1
      if (!b.deadline) return -1
      return a.deadline < b.deadline ? -1 : 1
    }
    return (b.fit_score ?? -1) - (a.fit_score ?? -1)
  })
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
