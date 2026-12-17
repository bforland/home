import { validateMicInput, type MicInput, type MicRecurrence } from '../../../../supabase/functions/_shared/micSchedule'
import type { MicSeriesRow } from './database'

// The add/edit form keeps every field as text; validateMicDraft turns it into the stored shape.
export interface MicDraft {
  title: string
  venueName: string
  address: string
  city: string
  recurrence: MicRecurrence
  weekday: string
  weekOfMonth: string
  onDate: string
  startTime: string
  signup: string
  sourceUrl: string
  notes: string
}

export const emptyMicDraft: MicDraft = {
  title: '', venueName: '', address: '', city: 'Denver', recurrence: 'weekly', weekday: '', weekOfMonth: '1', onDate: '', startTime: '20:00',
  signup: '', sourceUrl: '', notes: '',
}

export function draftFromMic(mic: MicSeriesRow): MicDraft {
  return {
    title: mic.title, venueName: mic.venue_name, address: mic.address ?? '', city: mic.city ?? '', recurrence: mic.recurrence,
    weekday: mic.weekday === null ? '' : String(mic.weekday), weekOfMonth: mic.week_of_month === null ? '1' : String(mic.week_of_month),
    onDate: mic.on_date ?? '', startTime: mic.start_time.slice(0, 5), signup: mic.signup ?? '', sourceUrl: mic.source_url ?? '', notes: mic.notes ?? '',
  }
}

const FRIENDLY: [RegExp, string][] = [
  [/^title /, 'Give the mic a name.'],
  [/^venue_name /, 'Add the venue.'],
  [/^weekday /, 'Pick the day of the week.'],
  [/^on_date .*one-off/, 'Pick the date.'],
  [/^on_date /, 'Pick one date it runs, so the app can count every other week from it.'],
  [/^start_time /, 'Add the start time.'],
  [/^source_url /, 'The link must be a web address starting with https://.'],
]

export function validateMicDraft(draft: MicDraft): { error: string | null; payload: Omit<MicInput, 'state'> & { state: string | null } } {
  const number = (value: string) => value.trim() === '' ? undefined : Number(value)
  const result = validateMicInput({
    title: draft.title, venue_name: draft.venueName, address: draft.address, city: draft.city, state: draft.city.trim() ? 'CO' : null,
    recurrence: draft.recurrence, weekday: number(draft.weekday), week_of_month: number(draft.weekOfMonth), on_date: draft.onDate || undefined,
    start_time: draft.startTime, signup: draft.signup, source_url: draft.sourceUrl.trim() || undefined, notes: draft.notes,
  })
  if (!result.ok) {
    const friendly = FRIENDLY.find(([pattern]) => pattern.test(result.message))
    return { error: friendly ? friendly[1] : result.message, payload: null as never }
  }
  return { error: null, payload: result.value }
}

// Mics with a coming date first, soonest first; then ones with no date left; switched-off ones last.
export function sortMics<Mic extends Pick<MicSeriesRow, 'active' | 'title'>>(mics: Mic[], nextDates: Map<string, string>, idOf: (mic: Mic) => string): Mic[] {
  const rank = (mic: Mic) => !mic.active ? 2 : nextDates.has(idOf(mic)) ? 0 : 1
  return [...mics].sort((a, b) => rank(a) - rank(b)
    || (nextDates.get(idOf(a)) ?? '').localeCompare(nextDates.get(idOf(b)) ?? '')
    || a.title.localeCompare(b.title))
}
