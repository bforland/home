// Open mics the tracker keeps itself (public.mic_series): validation, the fingerprint the database
// generates, a readable schedule, and the dates a schedule produces. Used by the scout-mcp server and
// by the app. micDates follows the same rules as public.refresh_mic_listings in SQL.

export const MIC_RECURRENCES = ['once', 'weekly', 'biweekly', 'monthly'] as const
export type MicRecurrence = typeof MIC_RECURRENCES[number]
export const WEEKS_OF_MONTH = [1, 2, 3, 4, 5, -1] as const

export interface MicSchedule {
  recurrence: MicRecurrence
  weekday: number | null // 0 = Sunday
  week_of_month: number | null // 1-5, or -1 for the last one
  on_date: string | null // YYYY-MM-DD: the date of a one-off, or one known date of an every-other-week mic
  start_time: string // HH:MM (the database returns HH:MM:SS)
}

export interface MicInput extends MicSchedule {
  title: string
  venue_name: string
  address: string | null
  city: string | null
  state: string | null
  signup: string | null
  source_url: string | null
  notes: string | null
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ORDINALS: Record<number, string> = { 1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth', 5: 'Fifth', [-1]: 'Last' }

const normalizeKey = (value: string) => value.replace(/[^a-zA-Z0-9]+/g, ' ').toLowerCase().trim()

// Same expression as the generated mic_series.fingerprint column.
export function micFingerprint(title: string, venueName: string): string {
  return `${normalizeKey(title)}|${normalizeKey(venueName)}`
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

const weekdayOf = (isoDate: string) => new Date(`${isoDate}T00:00:00Z`).getUTCDay()

export function formatTime(startTime: string): string {
  const [hours, minutes] = startTime.split(':').map(Number)
  const suffix = hours < 12 ? 'am' : 'pm'
  const hour12 = hours % 12 === 0 ? 12 : hours % 12
  return minutes ? `${hour12}:${String(minutes).padStart(2, '0')} ${suffix}` : `${hour12} ${suffix}`
}

function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${isoDate}T00:00:00Z`))
}

export function describeSchedule(schedule: MicSchedule): string {
  const time = formatTime(schedule.start_time)
  switch (schedule.recurrence) {
    case 'once': return `${formatDate(schedule.on_date!)}, ${time}`
    case 'weekly': return `Every ${WEEKDAY_NAMES[schedule.weekday!]}, ${time}`
    case 'biweekly': return `Every other ${WEEKDAY_NAMES[weekdayOf(schedule.on_date!)]}, ${time}`
    case 'monthly': return `${ORDINALS[schedule.week_of_month!]} ${WEEKDAY_NAMES[schedule.weekday!]} of the month, ${time}`
  }
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function matches(schedule: MicSchedule, isoDate: string): boolean {
  const weekday = weekdayOf(isoDate)
  switch (schedule.recurrence) {
    case 'once': return isoDate === schedule.on_date
    case 'weekly': return weekday === schedule.weekday
    case 'biweekly': {
      if (!schedule.on_date || isoDate < schedule.on_date) return false
      const days = Math.round((Date.parse(`${isoDate}T00:00:00Z`) - Date.parse(`${schedule.on_date}T00:00:00Z`)) / 86400000)
      return days % 14 === 0
    }
    case 'monthly': {
      if (weekday !== schedule.weekday) return false
      if (schedule.week_of_month === -1) return addDays(isoDate, 7).slice(5, 7) !== isoDate.slice(5, 7)
      return Math.floor((Number(isoDate.slice(8, 10)) - 1) / 7) + 1 === schedule.week_of_month
    }
  }
}

// The dates (YYYY-MM-DD) from fromDate through fromDate + days that the schedule falls on.
export function micDates(schedule: MicSchedule, fromDate: string, days: number): string[] {
  const dates: string[] = []
  for (let offset = 0; offset <= days; offset += 1) {
    const isoDate = addDays(fromDate, offset)
    if (matches(schedule, isoDate)) dates.push(isoDate)
  }
  return dates
}

type Result<T> = { ok: true; value: T } | { ok: false; message: string }
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message })
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function text(value: unknown, field: string, max: number, required = false): Result<string | null> {
  if (value === undefined || value === null) return required ? fail(`${field} is required`) : { ok: true, value: null }
  if (typeof value !== 'string') return fail(`${field} must be a string`)
  const trimmed = value.trim()
  if (!trimmed) return required ? fail(`${field} is required`) : { ok: true, value: null }
  if (trimmed.length > max) return fail(`${field} must be at most ${max} characters`)
  return { ok: true, value: trimmed }
}

const MIC_KEYS = ['title', 'venue_name', 'address', 'city', 'state', 'recurrence', 'weekday', 'week_of_month', 'on_date', 'start_time', 'signup', 'source_url', 'notes']

// Checks a mic from the scout or the app and returns it in the shape the table stores: fields a
// recurrence does not use are null, and an every-other-week mic gets the weekday of its known date.
export function validateMicInput(raw: unknown, { requireSourceUrl = false } = {}): Result<MicInput> {
  if (!isRecord(raw)) return fail('mic must be an object')
  const unknown = Object.keys(raw).filter(key => !MIC_KEYS.includes(key))
  if (unknown.length) return fail(`unknown key(s) ${unknown.join(', ')}`)
  const title = text(raw.title, 'title', 200, true); if (!title.ok) return title
  const venue = text(raw.venue_name, 'venue_name', 200, true); if (!venue.ok) return venue
  const address = text(raw.address, 'address', 300); if (!address.ok) return address
  const city = text(raw.city, 'city', 100); if (!city.ok) return city
  const state = text(raw.state, 'state', 50); if (!state.ok) return state
  const signup = text(raw.signup, 'signup', 500); if (!signup.ok) return signup
  const notes = text(raw.notes, 'notes', 2000); if (!notes.ok) return notes

  if (typeof raw.recurrence !== 'string' || !(MIC_RECURRENCES as readonly string[]).includes(raw.recurrence)) return fail(`recurrence must be one of ${MIC_RECURRENCES.join(', ')}`)
  const recurrence = raw.recurrence as MicRecurrence
  if (typeof raw.start_time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:00)?$/.test(raw.start_time)) return fail('start_time must be 24-hour HH:MM, such as 20:00')
  const startTime = raw.start_time.slice(0, 5)

  let weekday: number | null = null
  let weekOfMonth: number | null = null
  let onDate: string | null = null
  if (recurrence === 'once' || recurrence === 'biweekly') {
    if (!isIsoDate(raw.on_date)) return fail(recurrence === 'once' ? 'on_date (YYYY-MM-DD) is required for a one-off mic' : 'on_date (YYYY-MM-DD), one date it runs, is required for an every-other-week mic')
    onDate = raw.on_date
    if (recurrence === 'biweekly') weekday = weekdayOf(onDate)
  } else {
    if (typeof raw.weekday !== 'number' || !Number.isInteger(raw.weekday) || raw.weekday < 0 || raw.weekday > 6) return fail('weekday must be 0 (Sunday) to 6 (Saturday)')
    weekday = raw.weekday
    if (recurrence === 'monthly') {
      if (!(WEEKS_OF_MONTH as readonly unknown[]).includes(raw.week_of_month)) return fail('week_of_month must be 1-5, or -1 for the last one')
      weekOfMonth = raw.week_of_month as number
    }
  }

  let sourceUrl: string | null = null
  if (raw.source_url !== undefined && raw.source_url !== null && raw.source_url !== '') {
    if (typeof raw.source_url !== 'string' || raw.source_url.length > 2000) return fail('source_url must be a URL')
    let parsed: URL
    try { parsed = new URL(raw.source_url.trim()) } catch { return fail('source_url must be a valid URL') }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fail('source_url must start with https://')
    sourceUrl = parsed.href
  } else if (requireSourceUrl) {
    return fail('source_url is required: the page that shows this mic')
  }

  return {
    ok: true,
    value: {
      title: title.value!, venue_name: venue.value!, address: address.value, city: city.value, state: state.value,
      recurrence, weekday, week_of_month: weekOfMonth, on_date: onDate, start_time: startTime,
      signup: signup.value, source_url: sourceUrl, notes: notes.value,
    },
  }
}

export const micJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'venue_name', 'recurrence', 'start_time', 'source_url'],
  properties: {
    title: { type: 'string', maxLength: 200, description: 'The mic as it is billed, e.g. "Freak Train"' },
    venue_name: { type: 'string', maxLength: 200, description: 'e.g. "The Bug Theatre"' },
    address: { type: 'string', maxLength: 300 },
    city: { type: 'string', maxLength: 100 },
    state: { type: 'string', maxLength: 50 },
    recurrence: { type: 'string', enum: MIC_RECURRENCES, description: 'once: a single date (on_date). weekly: every week on weekday. biweekly: every other week (on_date is one date it runs). monthly: weekday plus week_of_month.' },
    weekday: { type: 'integer', minimum: 0, maximum: 6, description: '0 = Sunday ... 6 = Saturday. For weekly and monthly.' },
    week_of_month: { type: 'integer', enum: WEEKS_OF_MONTH, description: 'For monthly: 1-5, or -1 for the last one in the month' },
    on_date: { type: 'string', description: 'YYYY-MM-DD. For once and biweekly.' },
    start_time: { type: 'string', description: 'Show start, 24-hour HH:MM in local time, e.g. "20:00"' },
    signup: { type: 'string', maxLength: 500, description: 'How and when to sign up, slots and minutes, cost, e.g. "List at 7 pm in person, first 12 get 5 min, free"' },
    source_url: { type: 'string', description: 'The page that shows this mic' },
    notes: { type: 'string', maxLength: 2000, description: 'Anything else worth knowing, e.g. "Variety open stage, not billed as comedy; any act goes"' },
  },
} as const
