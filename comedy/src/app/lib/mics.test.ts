import { describe, expect, it } from 'vitest'
import { emptyMicDraft, sortMics, validateMicDraft } from './mics'

describe('validateMicDraft', () => {
  it('turns the form into the stored shape', () => {
    const { error, payload } = validateMicDraft({ ...emptyMicDraft, title: 'Freak Train', venueName: 'The Bug Theatre', recurrence: 'monthly', weekday: '1', weekOfMonth: '-1', sourceUrl: 'https://www.bugtheatre.org/freak-train' })
    expect(error).toBeNull()
    expect(payload).toMatchObject({ title: 'Freak Train', city: 'Denver', state: 'CO', weekday: 1, week_of_month: -1, on_date: null, start_time: '20:00', source_url: 'https://www.bugtheatre.org/freak-train' })
  })
  it('gives plain messages', () => {
    expect(validateMicDraft({ ...emptyMicDraft, venueName: 'X', weekday: '2' }).error).toBe('Give the mic a name.')
    expect(validateMicDraft({ ...emptyMicDraft, title: 'X', venueName: 'Y' }).error).toBe('Pick the day of the week.')
    expect(validateMicDraft({ ...emptyMicDraft, title: 'X', venueName: 'Y', recurrence: 'once' }).error).toBe('Pick the date.')
    expect(validateMicDraft({ ...emptyMicDraft, title: 'X', venueName: 'Y', recurrence: 'biweekly' }).error).toBe('Pick one date it runs, so the app can count every other week from it.')
    expect(validateMicDraft({ ...emptyMicDraft, title: 'X', venueName: 'Y', weekday: '2', sourceUrl: 'ftp://x' }).error).toBe('The link must be a web address starting with https://.')
  })
})

describe('sortMics', () => {
  it('puts coming dates first, then mics with none, then switched-off ones', () => {
    const mics = [
      { id: 'off', title: 'A', active: false }, { id: 'none', title: 'B', active: true },
      { id: 'later', title: 'C', active: true }, { id: 'soon', title: 'D', active: true },
    ]
    const next = new Map([['later', '2027-01-25T03:00:00Z'], ['soon', '2026-12-19T03:00:00Z'], ['off', '2026-12-18T03:00:00Z']])
    expect(sortMics(mics, next, mic => mic.id).map(mic => mic.id)).toEqual(['soon', 'later', 'none', 'off'])
  })
})
