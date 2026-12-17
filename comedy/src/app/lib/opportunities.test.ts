import { describe, expect, it } from 'vitest'
import { contactLink, deadlineCountdown, inTab, milesInText, opportunityDate, opportunityMiles, placeLabel, sortOpportunities, sortValue } from './opportunities'

const blank = { event_start: null, event_end: null, location: null, distance_miles: null, fee_usd: null }

describe('sortOpportunities', () => {
  it('orders by deadline, nulls last, then fit score', () => {
    const rows = ([
      { id: 'none-high', deadline: null, fit_score: 99 }, { id: 'late', deadline: '2027-03-01', fit_score: 90 },
      { id: 'soon-low', deadline: '2027-01-01', fit_score: 10 }, { id: 'soon-high', deadline: '2027-01-01', fit_score: 70 },
      { id: 'none-low', deadline: null, fit_score: 5 }, { id: 'none-null-score', deadline: null, fit_score: null },
    ] as { id: string; deadline: string | null; fit_score: number | null }[]).map(row => ({ ...blank, ...row }))
    expect(sortOpportunities(rows).map(row => row.id)).toEqual(['soon-high', 'soon-low', 'late', 'none-high', 'none-low', 'none-null-score'])
  })
  it('does not mutate its input', () => {
    const rows = [{ ...blank, deadline: '2027-02-01', fit_score: 1 }, { ...blank, deadline: '2027-01-01', fit_score: 1 }]
    sortOpportunities(rows)
    expect(rows[0].deadline).toBe('2027-02-01')
  })
})

describe('deadlineCountdown', () => {
  const today = '2026-12-16'
  it('marks under 7 days as urgent', () => {
    expect(deadlineCountdown('2026-12-22', today)).toEqual({ text: '6 days left', urgent: true })
    expect(deadlineCountdown('2026-12-23', today)).toEqual({ text: '7 days left', urgent: false })
    expect(deadlineCountdown('2026-12-17', today)).toEqual({ text: '1 day left', urgent: true })
    expect(deadlineCountdown('2026-12-16', today)).toEqual({ text: 'Due today', urgent: true })
  })
  it('handles past and missing deadlines', () => {
    expect(deadlineCountdown('2026-12-10', today)).toEqual({ text: 'Closed 6 days ago', urgent: false })
    expect(deadlineCountdown(null, today).urgent).toBe(false)
  })
  it('counts across a daylight-saving boundary correctly', () => {
    expect(deadlineCountdown('2027-03-15', '2027-03-01').text).toBe('14 days left')
  })
})

describe('inTab', () => {
  it('groups statuses', () => {
    expect(inTab({ status: 'dismissed' }, 'archive')).toBe(true)
    expect(inTab({ status: 'accepted' }, 'applied')).toBe(true)
    expect(inTab({ status: 'new' }, 'interested')).toBe(false)
  })
})

describe('contactLink', () => {
  it('links emails, Instagram handles and https pages', () => {
    expect(contactLink('email', 'book@show.example')).toEqual({ label: 'Email: book@show.example', href: 'mailto:book@show.example' })
    expect(contactLink('instagram', '@rotatingtapcomedy')).toEqual({ label: 'Instagram: @rotatingtapcomedy', href: 'https://www.instagram.com/rotatingtapcomedy/' })
    expect(contactLink('form', 'https://comiccents.com/contact')).toEqual({ label: 'Contact form: https://comiccents.com/contact', href: 'https://comiccents.com/contact' })
  })
  it('shows anything else as plain text', () => {
    expect(contactLink('in_person', 'Talk to the host after the Tuesday mic')?.href).toBeNull()
    expect(contactLink('website', 'javascript:alert(1)')?.href).toBeNull()
    expect(contactLink('email', null)).toBeNull()
  })
})

describe('sorting options', () => {
  const row = (id: string, fields: Partial<{ deadline: string | null; fit_score: number | null; event_start: string | null; event_end: string | null; location: string | null; distance_miles: number | null; fee_usd: number | null }>) =>
    ({ id, deadline: null, fit_score: null, event_start: null, event_end: null, location: null, distance_miles: null, fee_usd: null, ...fields })
  it('sorts by distance read from the location, unknown last', () => {
    const rows = [row('far', { location: 'Fort Collins, CO (65 mi)' }), row('none', { location: 'Online' }), row('near', { location: 'Golden, CO · 15 miles' }), row('zero', { location: 'Denver, CO (0 mi)' })]
    expect(sortOpportunities(rows, 'distance').map(entry => entry.id)).toEqual(['zero', 'near', 'far', 'none'])
  })
  it('sorts by the stored distance first, falling back to miles in the text', () => {
    const rows = [row('stored-far', { location: 'Pueblo, CO', distance_miles: 112 }), row('text-near', { location: 'Golden, CO (15 mi)' }),
      row('stored-wins', { location: 'Boulder, CO (99 mi)', distance_miles: 28 }), row('none', { location: 'Online' })]
    expect(sortOpportunities(rows, 'distance').map(entry => entry.id)).toEqual(['text-near', 'stored-wins', 'stored-far', 'none'])
  })
  it('sorts by event date (else deadline), then fit score', () => {
    const rows = [row('none', {}), row('deadline-only', { deadline: '2027-03-01' }), row('late', { event_start: '2027-05-01' }), row('end-only', { event_end: '2027-02-01' }), row('early-low', { event_start: '2027-01-10', fit_score: 10 }), row('early-high', { event_start: '2027-01-10', fit_score: 80 })]
    expect(sortOpportunities(rows, 'date').map(entry => entry.id)).toEqual(['early-high', 'early-low', 'end-only', 'deadline-only', 'late', 'none'])
  })
  it('sorts by cost, free first and unknown last', () => {
    const rows = [row('unknown', {}), row('forty', { fee_usd: 40 }), row('free', { fee_usd: 0 }), row('five', { fee_usd: 5 })]
    expect(sortOpportunities(rows, 'cost').map(entry => entry.id)).toEqual(['free', 'five', 'forty', 'unknown'])
  })
})

describe('miles', () => {
  it('reads miles from the location text', () => {
    expect(milesInText('Boulder, CO (28 mi)')).toBe(28)
    expect(milesInText('Austin, TX · 1,030 miles')).toBe(1030)
    expect(milesInText('Colorado Springs, CO (70.5 mi from Denver)')).toBe(70.5)
    expect(milesInText('Minneapolis, MN')).toBeNull()
    expect(milesInText('Detroit, MI')).toBeNull()
    expect(milesInText(null)).toBeNull()
  })
  it('prefers the stored distance, including zero', () => {
    expect(opportunityMiles({ location: 'Boulder, CO (99 mi)', distance_miles: 28 })).toBe(28)
    expect(opportunityMiles({ location: 'Denver, CO', distance_miles: 0 })).toBe(0)
    expect(opportunityMiles({ location: 'Golden, CO (15 mi)', distance_miles: null })).toBe(15)
  })
  it('adds the miles to the place line only when the text lacks them', () => {
    expect(placeLabel({ location: 'Boulder, CO', distance_miles: 28 })).toBe('Boulder, CO (28 mi)')
    expect(placeLabel({ location: 'Boulder, CO (28 mi)', distance_miles: 28 })).toBe('Boulder, CO (28 mi)')
    expect(placeLabel({ location: null, distance_miles: 12.5 })).toBe('12.5 mi')
    expect(placeLabel({ location: 'Online', distance_miles: null })).toBe('Online')
    expect(placeLabel({ location: null, distance_miles: null })).toBeNull()
  })
})

describe('collapsed card labels', () => {
  const base = { type: 'festival' as const, event_start: null, event_end: null, deadline: null, recurrence: null, location: null, distance_miles: null, fee_usd: null, fit_score: null }
  it('shows the event dates, else recurrence or deadline', () => {
    expect(opportunityDate({ ...base, event_start: '2027-04-01', event_end: '2027-04-03' })).toBe('2027-04-01 to 2027-04-03')
    expect(opportunityDate({ ...base, type: 'recurring_show', recurrence: 'Every Tuesday, 8 pm' })).toBe('Every Tuesday, 8 pm')
    expect(opportunityDate({ ...base, deadline: '2027-02-01' })).toBe('Deadline 2027-02-01')
    expect(opportunityDate(base)).toBe('Dates not listed')
  })
  it('adds the sort value unless the date line already shows it', () => {
    expect(sortValue({ ...base, location: 'Boulder, CO (28 mi)' }, 'distance')).toBe('28 mi')
    expect(sortValue({ ...base, fee_usd: 0 }, 'cost')).toBe('Free')
    expect(sortValue({ ...base, fee_usd: 40 }, 'cost')).toBe('$40')
    expect(sortValue({ ...base, deadline: '2027-02-01' }, 'deadline')).toBeNull()
    expect(sortValue({ ...base, event_start: '2027-04-01', deadline: '2027-02-01' }, 'deadline')).toBe('Deadline 2027-02-01')
    expect(sortValue({ ...base, type: 'producer' }, 'deadline')).toBeNull()
    expect(sortValue(base, 'date')).toBeNull()
  })
})
