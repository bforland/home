import { describe, expect, it } from 'vitest'
import type { ComedianProfileRow } from './database'
import {
  bioStatus, blackoutText, draftFromProfile, emptyProfileDraft, formatDateRange, parseBlackoutText, parseDateRange,
  parseMinutesList, validateProfileDraft, validateTapeDraft, wordCount,
} from './profile'

describe('parseDateRange', () => {
  it('reads Postgres half-open ranges as inclusive days', () => {
    expect(parseDateRange('[2026-12-20,2026-12-28)')).toEqual({ start: '2026-12-20', end: '2026-12-27' })
    expect(parseDateRange('[2026-12-20,2026-12-28]')).toEqual({ start: '2026-12-20', end: '2026-12-28' })
    expect(parseDateRange('(2026-12-19,2026-12-21)')).toEqual({ start: '2026-12-20', end: '2026-12-20' })
    expect(parseDateRange('["2026-12-31","2027-01-03")')).toEqual({ start: '2026-12-31', end: '2027-01-02' })
  })
  it('rejects malformed or empty ranges', () => {
    expect(parseDateRange('empty')).toBeNull()
    expect(parseDateRange('[2026-12-20,2026-12-20)')).toBeNull()
    expect(parseDateRange('[12/20,12/28)')).toBeNull()
  })
  it('round-trips through formatDateRange', () => {
    expect(formatDateRange({ start: '2026-12-20', end: '2026-12-27' })).toBe('[2026-12-20,2026-12-27]')
  })
})

describe('blackout text', () => {
  it('parses one range or day per line', () => {
    expect(parseBlackoutText('2026-12-24 to 2026-12-26\n\n2027-01-05')).toEqual({ ranges: ['[2026-12-24,2026-12-26]', '[2027-01-05,2027-01-05]'], errors: [] })
  })
  it('reports bad and backwards lines', () => {
    const { errors } = parseBlackoutText('soon\n2027-02-02 to 2027-02-01')
    expect(errors).toHaveLength(2)
  })
  it('renders stored ranges back to text', () => {
    expect(blackoutText(['[2026-12-24,2026-12-27)', '[2027-01-05,2027-01-06)'])).toBe('2026-12-24 to 2026-12-26\n2027-01-05')
  })
})

describe('word counts', () => {
  it('counts words across whitespace', () => {
    expect(wordCount('')).toBe(0)
    expect(wordCount('  one  two\nthree ')).toBe(3)
  })
  it('compares against the target', () => {
    expect(bioStatus('', 50).state).toBe('empty')
    expect(bioStatus('a b c', 50)).toEqual({ count: 3, target: 50, state: 'ok' })
    expect(bioStatus(Array(51).fill('w').join(' '), 50).state).toBe('over')
  })
})

describe('parseMinutesList', () => {
  it('sorts and dedupes', () => expect(parseMinutesList('10, 5 5')).toEqual({ minutes: [5, 10], error: null }))
  it('rejects non-integers', () => expect(parseMinutesList('5, ten').error).toMatch(/whole minutes/))
})

describe('validateProfileDraft', () => {
  it('builds a payload from a good draft', () => {
    const { errors, payload } = validateProfileDraft({ ...emptyProfileDraft, travelRadiusMiles: '150', readySetMinutes: '10,5', blackoutText: '2026-12-24', bio50: ' Hi ' })
    expect(errors).toEqual([])
    expect(payload).toMatchObject({ travel_radius_miles: 150, ready_set_minutes: [5, 10], blackout_dates: ['[2026-12-24,2026-12-24]'], bio_50: 'Hi', credits: null })
  })
  it('collects every error', () => {
    const { errors } = validateProfileDraft({ ...emptyProfileDraft, homeCity: ' ', travelRadiusMiles: '-1', yearsPerforming: '1.5', readySetMinutes: 'x', blackoutText: 'later' })
    expect(errors).toHaveLength(5)
  })
})

describe('draftFromProfile', () => {
  it('maps a stored row to form text', () => {
    const row: ComedianProfileRow = {
      owner_id: 'o', home_city: 'Denver, CO', travel_radius_miles: 100, willing_to_fly: true, blackout_dates: ['[2026-12-24,2026-12-27)'],
      material_rating: 'mostly_clean', ready_set_minutes: [5, 10], credits: null, bio_50: 'b', bio_150: null, bio_300: null,
      years_performing: 3, notes_for_scout: null, updated_at: '',
    }
    expect(draftFromProfile(row)).toMatchObject({ travelRadiusMiles: '100', readySetMinutes: '5, 10', blackoutText: '2026-12-24 to 2026-12-26', credits: '', yearsPerforming: '3' })
    expect(draftFromProfile(null)).toEqual(emptyProfileDraft)
  })
})

describe('validateTapeDraft', () => {
  const good = { title: 'Clean 5', url: 'https://youtu.be/x', minutes: '5', isClean: true, isUnedited: false, recordedOn: '2026-10-01', notes: '' }
  it('accepts a good tape', () => expect(validateTapeDraft(good)).toMatchObject({ errors: [], payload: { minutes: 5, notes: null } }))
  it('requires a title and an https link', () => {
    expect(validateTapeDraft({ ...good, title: '', url: 'http://x.com' }).errors).toHaveLength(2)
  })
})
