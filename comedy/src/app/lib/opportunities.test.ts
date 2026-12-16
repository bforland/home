import { describe, expect, it } from 'vitest'
import { contactLink, deadlineCountdown, inTab, sortOpportunities } from './opportunities'

describe('sortOpportunities', () => {
  it('orders by deadline, nulls last, then fit score', () => {
    const rows = [
      { id: 'none-high', deadline: null, fit_score: 99 }, { id: 'late', deadline: '2027-03-01', fit_score: 90 },
      { id: 'soon-low', deadline: '2027-01-01', fit_score: 10 }, { id: 'soon-high', deadline: '2027-01-01', fit_score: 70 },
      { id: 'none-low', deadline: null, fit_score: 5 }, { id: 'none-null-score', deadline: null, fit_score: null },
    ]
    expect(sortOpportunities(rows).map(row => row.id)).toEqual(['soon-high', 'soon-low', 'late', 'none-high', 'none-low', 'none-null-score'])
  })
  it('does not mutate its input', () => {
    const rows = [{ deadline: '2027-02-01', fit_score: 1 }, { deadline: '2027-01-01', fit_score: 1 }]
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
