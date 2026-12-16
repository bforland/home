import { describe, expect, it } from 'vitest'
import { computeFingerprint, normalizeTitle, registrableDomain } from './scoutFingerprint'

describe('registrableDomain', () => {
  it.each([
    ['https://www.denverfringe.com/apply', 'denverfringe.com'],
    ['https://apply.filmfreeway.com/x', 'filmfreeway.com'],
    ['https://festival.example.co.uk/a', 'example.co.uk'],
    ['not a url', ''],
  ])('%s -> %s', (url, expected) => expect(registrableDomain(url)).toBe(expected))
})

describe('normalizeTitle', () => {
  it('lowercases, strips punctuation and year tokens, and drops filler words', () => {
    expect(normalizeTitle('The 2027 Annual Denver Comedy Festival!')).toBe('denver festival')
    expect(normalizeTitle("Hell's Kitchen: Open-Mic Contest")).toBe('hell s kitchen open mic contest')
  })
})

describe('computeFingerprint', () => {
  it('gives one fingerprint for the same festival listed with a year and with "Annual"', () => {
    const a = computeFingerprint({ title: 'Denver Comedy Festival 2027', submission_url: 'https://www.denverfest.com/submit', event_start: '2027-06-10' })
    const b = computeFingerprint({ title: 'The Annual Denver Festival', source_urls: ['https://denverfest.com/'], event_start: '2027-06-12' })
    expect(a).toBe('denverfest.com|denver festival|2027')
    expect(b).toBe(a)
  })
  it('separates different years and different domains', () => {
    const base = { title: 'Denver Festival', submission_url: 'https://denverfest.com/' }
    expect(computeFingerprint({ ...base, event_start: '2027-06-10' })).not.toBe(computeFingerprint({ ...base, event_start: '2028-06-10' }))
    expect(computeFingerprint({ ...base, event_start: '2027-06-10' })).not.toBe(computeFingerprint({ ...base, submission_url: 'https://other.com/', event_start: '2027-06-10' }))
  })
  it('falls back to title year, then deadline year, then unknown', () => {
    expect(computeFingerprint({ title: 'Fest 2029', submission_url: 'https://a.com/' })).toBe('a.com|fest|2029')
    expect(computeFingerprint({ title: 'Fest', submission_url: 'https://a.com/', deadline: '2027-01-02' })).toBe('a.com|fest|2027')
    expect(computeFingerprint({ title: 'Fest', submission_url: 'https://a.com/' })).toBe('a.com|fest|unknown')
  })
  it('ignores dates for ongoing shows, producers and clubs', () => {
    const show = { title: 'The Hai Comedy Show', type: 'recurring_show', submission_url: 'https://www.eventbrite.com/e/the-hai-comedy-show-1' }
    expect(computeFingerprint({ ...show, event_start: '2026-12-20' })).toBe('eventbrite.com|hai comedy show|ongoing')
    expect(computeFingerprint({ ...show, event_start: '2027-01-17' })).toBe(computeFingerprint({ ...show, event_start: '2026-12-20' }))
    expect(computeFingerprint({ ...show, type: 'festival', event_start: '2027-01-17' })).toBe('eventbrite.com|hai comedy show|2027')
  })
})
