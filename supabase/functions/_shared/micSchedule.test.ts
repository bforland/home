import { describe, expect, it } from 'vitest'
import { describeSchedule, micDates, micFingerprint, validateMicInput, type MicSchedule } from './micSchedule'

const schedule = (patch: Partial<MicSchedule>): MicSchedule => ({ recurrence: 'weekly', weekday: null, week_of_month: null, on_date: null, start_time: '20:00', ...patch })

describe('micDates', () => {
  it('finds the last Monday of each month (Freak Train)', () => {
    expect(micDates(schedule({ recurrence: 'monthly', weekday: 1, week_of_month: -1 }), '2026-12-17', 70)).toEqual(['2026-12-28', '2027-01-25', '2027-02-22'])
  })
  it('finds the nth weekday, and a fifth one only in months that have it', () => {
    expect(micDates(schedule({ recurrence: 'monthly', weekday: 4, week_of_month: 2 }), '2026-12-01', 62)).toEqual(['2026-12-10', '2027-01-14'])
    expect(micDates(schedule({ recurrence: 'monthly', weekday: 4, week_of_month: 5 }), '2026-12-01', 62)).toEqual(['2026-12-31'])
  })
  it('handles weekly, every other week from a known date, and one-offs', () => {
    expect(micDates(schedule({ weekday: 2 }), '2026-12-17', 14)).toEqual(['2026-12-22', '2026-12-29'])
    expect(micDates(schedule({ recurrence: 'biweekly', on_date: '2026-12-09' }), '2026-12-01', 30)).toEqual(['2026-12-09', '2026-12-23'])
    expect(micDates(schedule({ recurrence: 'once', on_date: '2026-12-18' }), '2026-12-17', 90)).toEqual(['2026-12-18'])
  })
})

describe('describeSchedule', () => {
  it('reads like a listing', () => {
    expect(describeSchedule(schedule({ recurrence: 'monthly', weekday: 1, week_of_month: -1 }))).toBe('Last Monday of the month, 8 pm')
    expect(describeSchedule(schedule({ weekday: 2, start_time: '19:30:00' }))).toBe('Every Tuesday, 7:30 pm')
    expect(describeSchedule(schedule({ recurrence: 'biweekly', on_date: '2026-12-09' }))).toBe('Every other Wednesday, 8 pm')
    expect(describeSchedule(schedule({ recurrence: 'once', on_date: '2026-12-18' }))).toBe('Fri, Dec 18, 2026, 8 pm')
  })
})

describe('micFingerprint', () => {
  it('ignores case and punctuation, like the generated column', () => {
    expect(micFingerprint("Tag, You're It!", ' RISE  Comedy ')).toBe('tag you re it|rise comedy')
  })
})

describe('validateMicInput', () => {
  const base = { title: ' Freak Train ', venue_name: 'The Bug Theatre', recurrence: 'monthly', weekday: 1, week_of_month: -1, start_time: '20:00' }
  it('trims, and clears fields the recurrence does not use', () => {
    expect(validateMicInput({ ...base, on_date: '2026-12-28' })).toEqual({ ok: true, value: {
      title: 'Freak Train', venue_name: 'The Bug Theatre', address: null, city: null, state: null, recurrence: 'monthly', weekday: 1, week_of_month: -1,
      on_date: null, start_time: '20:00', signup: null, source_url: null, notes: null,
    } })
    expect(validateMicInput({ ...base, recurrence: 'biweekly', on_date: '2026-12-09' })).toMatchObject({ ok: true, value: { weekday: 3, week_of_month: null, on_date: '2026-12-09' } })
  })
  it.each([
    [{ ...base, title: '  ' }, 'title is required'],
    [{ ...base, recurrence: 'daily' }, 'recurrence must be one of once, weekly, biweekly, monthly'],
    [{ ...base, start_time: '8pm' }, 'start_time must be 24-hour HH:MM, such as 20:00'],
    [{ ...base, week_of_month: 0 }, 'week_of_month must be 1-5, or -1 for the last one'],
    [{ ...base, recurrence: 'weekly', weekday: 7 }, 'weekday must be 0 (Sunday) to 6 (Saturday)'],
    [{ ...base, recurrence: 'once' }, 'on_date (YYYY-MM-DD) is required for a one-off mic'],
    [{ ...base, source_url: 'javascript:alert(1)' }, 'source_url must start with https://'],
    [{ ...base, extra: 1 }, 'unknown key(s) extra'],
  ])('rejects %j', (input, message) => {
    expect(validateMicInput(input)).toEqual({ ok: false, message })
  })
  it('requires a source page when asked', () => {
    expect(validateMicInput(base, { requireSourceUrl: true })).toEqual({ ok: false, message: 'source_url is required: the page that shows this mic' })
  })
})
