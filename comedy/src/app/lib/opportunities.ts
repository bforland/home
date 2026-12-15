import type { OpportunityRow, OpportunityStatus } from './database'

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
