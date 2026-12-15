import type { ComedianProfileRow, MaterialRating, TapeRow } from './database'

export interface DateRange { start: string; end: string }
const isoDate = /^\d{4}-\d{2}-\d{2}$/

function addDays(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

// Postgres returns daterange values like "[2026-12-20,2026-12-28)" (upper bound exclusive).
// We expose them as inclusive start/end days.
export function parseDateRange(value: string): DateRange | null {
  const match = value.trim().match(/^([[(])\s*"?(\d{4}-\d{2}-\d{2})"?\s*,\s*"?(\d{4}-\d{2}-\d{2})"?\s*([\])])$/)
  if (!match) return null
  const [, openBracket, lower, upper, closeBracket] = match
  const start = openBracket === '(' ? addDays(lower, 1) : lower
  const end = closeBracket === ')' ? addDays(upper, -1) : upper
  return end < start ? null : { start, end }
}

export function formatDateRange({ start, end }: DateRange) {
  return `[${start},${end}]`
}

export function parseBlackoutText(text: string): { ranges: string[]; errors: string[] } {
  const ranges: string[] = []
  const errors: string[] = []
  for (const line of text.split('\n').map(entry => entry.trim()).filter(Boolean)) {
    const [start, end = start] = line.split(/\s*(?:to|–|—|\.\.)\s*/).map(part => part.trim())
    if (!isoDate.test(start) || !isoDate.test(end) || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) { errors.push(`"${line}" is not a date or "start to end" range (YYYY-MM-DD)`); continue }
    if (end < start) { errors.push(`"${line}" ends before it starts`); continue }
    ranges.push(formatDateRange({ start, end }))
  }
  return { ranges, errors }
}

export function blackoutText(ranges: string[]) {
  return ranges.map(parseDateRange).filter((range): range is DateRange => range !== null)
    .map(range => range.start === range.end ? range.start : `${range.start} to ${range.end}`).join('\n')
}

export function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0
}

export function bioStatus(text: string, target: number) {
  const count = wordCount(text)
  return { count, target, state: count === 0 ? 'empty' as const : count > target ? 'over' as const : 'ok' as const }
}

export function parseMinutesList(text: string): { minutes: number[]; error: string | null } {
  const parts = text.split(/[,\s]+/).filter(Boolean)
  const minutes = parts.map(Number)
  if (minutes.some(value => !Number.isInteger(value) || value < 1 || value > 120)) return { minutes: [], error: 'Set lengths must be whole minutes from 1 to 120, like "5, 10, 20".' }
  return { minutes: [...new Set(minutes)].sort((a, b) => a - b), error: null }
}

export interface ProfileDraft {
  homeCity: string; travelRadiusMiles: string; willingToFly: boolean; blackoutText: string
  materialRating: MaterialRating; readySetMinutes: string; credits: string
  bio50: string; bio150: string; bio300: string; yearsPerforming: string; notesForScout: string
}

export const emptyProfileDraft: ProfileDraft = {
  homeCity: 'Denver, CO', travelRadiusMiles: '', willingToFly: false, blackoutText: '', materialRating: 'clean',
  readySetMinutes: '', credits: '', bio50: '', bio150: '', bio300: '', yearsPerforming: '', notesForScout: '',
}

export function draftFromProfile(row: ComedianProfileRow | null): ProfileDraft {
  if (!row) return emptyProfileDraft
  return {
    homeCity: row.home_city, travelRadiusMiles: row.travel_radius_miles?.toString() ?? '', willingToFly: row.willing_to_fly,
    blackoutText: blackoutText(row.blackout_dates), materialRating: row.material_rating,
    readySetMinutes: row.ready_set_minutes.join(', '), credits: row.credits ?? '',
    bio50: row.bio_50 ?? '', bio150: row.bio_150 ?? '', bio300: row.bio_300 ?? '',
    yearsPerforming: row.years_performing?.toString() ?? '', notesForScout: row.notes_for_scout ?? '',
  }
}

function optionalInteger(text: string, label: string, errors: string[]) {
  if (!text.trim()) return null
  const value = Number(text)
  if (!Number.isInteger(value) || value < 0) { errors.push(`${label} must be a whole number, 0 or more`); return null }
  return value
}

export function validateProfileDraft(draft: ProfileDraft) {
  const errors: string[] = []
  if (!draft.homeCity.trim()) errors.push('Home city is required')
  const blackout = parseBlackoutText(draft.blackoutText)
  errors.push(...blackout.errors)
  const minutes = parseMinutesList(draft.readySetMinutes)
  if (minutes.error && draft.readySetMinutes.trim()) errors.push(minutes.error)
  const travelRadiusMiles = optionalInteger(draft.travelRadiusMiles, 'Travel radius', errors)
  const yearsPerforming = optionalInteger(draft.yearsPerforming, 'Years performing', errors)
  const emptyToNull = (text: string) => text.trim() || null
  return {
    errors,
    payload: {
      home_city: draft.homeCity.trim(), travel_radius_miles: travelRadiusMiles, willing_to_fly: draft.willingToFly,
      blackout_dates: blackout.ranges, material_rating: draft.materialRating,
      ready_set_minutes: minutes.error ? [] : minutes.minutes, credits: emptyToNull(draft.credits),
      bio_50: emptyToNull(draft.bio50), bio_150: emptyToNull(draft.bio150), bio_300: emptyToNull(draft.bio300),
      years_performing: yearsPerforming, notes_for_scout: emptyToNull(draft.notesForScout),
    },
  }
}

export interface TapeDraft { title: string; url: string; minutes: string; isClean: boolean; isUnedited: boolean; recordedOn: string; notes: string }
export const emptyTapeDraft: TapeDraft = { title: '', url: '', minutes: '', isClean: true, isUnedited: false, recordedOn: '', notes: '' }

export function draftFromTape(row: TapeRow): TapeDraft {
  return { title: row.title, url: row.url, minutes: row.minutes?.toString() ?? '', isClean: row.is_clean, isUnedited: row.is_unedited, recordedOn: row.recorded_on ?? '', notes: row.notes ?? '' }
}

export function validateTapeDraft(draft: TapeDraft) {
  const errors: string[] = []
  if (!draft.title.trim()) errors.push('Tape title is required')
  let url = draft.url.trim()
  try { if (new URL(url).protocol !== 'https:') throw new Error('not https') } catch { errors.push('Tape link must be an https URL'); url = '' }
  let minutes: number | null = null
  if (draft.minutes.trim()) {
    minutes = Number(draft.minutes)
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 999) { errors.push('Minutes must be a positive number'); minutes = null }
  }
  if (draft.recordedOn && !isoDate.test(draft.recordedOn)) errors.push('Recorded date must be YYYY-MM-DD')
  return {
    errors,
    payload: {
      title: draft.title.trim(), url, minutes, is_clean: draft.isClean, is_unedited: draft.isUnedited,
      recorded_on: draft.recordedOn || null, notes: draft.notes.trim() || null,
    },
  }
}
