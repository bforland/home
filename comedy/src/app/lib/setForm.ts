import type { ListingRow, SetKind, SetRow } from './database'
import { normalizeRecorderShareUrl } from './recorderLink'

export interface SetDraft {
  kind: SetKind
  performedAtLocal: string
  venueId: string
  venueName: string
  listingId: number | null
  slotMinutes: string
  stageMinutes: string
  rating: string
  crowdSize: string
  notes: string
  recorderShareUrl: string
  transcript: string
}

export type SetDraftErrors = Partial<Record<keyof SetDraft, string>>

export type SetPayload = Pick<SetRow,
  'kind' | 'performed_at' | 'venue_id' | 'listing_id' | 'slot_minutes' |
  'stage_minutes' | 'rating' | 'crowd_size' | 'notes' | 'recorder_share_url' | 'transcript'>

export function emptySetDraft(now: Date): SetDraft {
  return {
    kind: 'open_mic', performedAtLocal: toDatetimeLocalValue(now.toISOString()),
    venueId: '', venueName: '', listingId: null, slotMinutes: '', stageMinutes: '',
    rating: '', crowdSize: '', notes: '', recorderShareUrl: '', transcript: '',
  }
}

export function draftFromListing(listing: ListingRow, venueId: string): SetDraft {
  return {
    ...emptySetDraft(new Date(listing.starts_at)),
    kind: listing.kind, venueId, venueName: listing.venue_name ?? listing.title, listingId: listing.id,
  }
}

export function draftFromSet(setRow: SetRow, venueName: string): SetDraft {
  return {
    kind: setRow.kind, performedAtLocal: toDatetimeLocalValue(setRow.performed_at),
    venueId: setRow.venue_id ?? '', venueName, listingId: setRow.listing_id,
    slotMinutes: setRow.slot_minutes?.toString() ?? '', stageMinutes: setRow.stage_minutes?.toString() ?? '',
    rating: setRow.rating?.toString() ?? '', crowdSize: setRow.crowd_size?.toString() ?? '',
    notes: setRow.notes ?? '', recorderShareUrl: setRow.recorder_share_url ?? '', transcript: setRow.transcript ?? '',
  }
}

export function validateSetDraft(draft: SetDraft): SetDraftErrors {
  const errors: SetDraftErrors = {}
  try {
    fromDatetimeLocalValue(draft.performedAtLocal)
  } catch {
    errors.performedAtLocal = 'Enter a valid local date and time.'
  }
  if (!draft.venueId.trim() && !draft.venueName.trim()) errors.venueName = 'Enter a venue name.'

  if (draft.slotMinutes.trim() && (!Number.isFinite(Number(draft.slotMinutes)) || Number(draft.slotMinutes) <= 0)) {
    errors.slotMinutes = 'Slot minutes must be greater than zero.'
  }
  if (draft.stageMinutes.trim() && (!Number.isFinite(Number(draft.stageMinutes)) || Number(draft.stageMinutes) < 0)) {
    errors.stageMinutes = 'Stage minutes must be zero or greater.'
  }
  if (draft.rating.trim() && (!Number.isInteger(Number(draft.rating)) || Number(draft.rating) < 1 || Number(draft.rating) > 5)) {
    errors.rating = 'Rating must be a whole number from 1 to 5.'
  }
  if (draft.crowdSize.trim() && (!Number.isInteger(Number(draft.crowdSize)) || Number(draft.crowdSize) < 0)) {
    errors.crowdSize = 'Crowd size must be a whole number of zero or greater.'
  }
  if (draft.recorderShareUrl.trim() && !normalizeRecorderShareUrl(draft.recorderShareUrl)) {
    errors.recorderShareUrl = 'Enter an HTTPS share link from recorder.google.com.'
  }
  return errors
}

export function draftToSetPayload(draft: SetDraft): SetPayload {
  const nullableText = (value: string) => value.trim() || null
  const nullableNumber = (value: string) => value.trim() ? Number(value) : null
  return {
    kind: draft.kind, performed_at: fromDatetimeLocalValue(draft.performedAtLocal),
    venue_id: nullableText(draft.venueId), listing_id: draft.listingId,
    slot_minutes: nullableNumber(draft.slotMinutes), stage_minutes: nullableNumber(draft.stageMinutes),
    rating: nullableNumber(draft.rating), crowd_size: nullableNumber(draft.crowdSize),
    notes: nullableText(draft.notes), recorder_share_url: normalizeRecorderShareUrl(draft.recorderShareUrl),
    transcript: nullableText(draft.transcript),
  }
}

export function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid date and time')
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function fromDatetimeLocalValue(local: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error('Invalid local date and time')
  const date = new Date(local)
  // Round-tripping rejects impossible calendar dates and times skipped by DST.
  if (!Number.isFinite(date.getTime()) || toDatetimeLocalValue(date.toISOString()) !== local) {
    throw new Error('Invalid local date and time')
  }
  return date.toISOString()
}
