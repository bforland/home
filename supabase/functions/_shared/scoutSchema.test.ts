import { describe, expect, it } from 'vitest'
import { isIsoDate, validateOpportunity, validateSaveInput } from './scoutSchema'

const valid = () => ({
  title: 'Denver Fringe Comedy Showcase', type: 'festival', submission_url: 'https://denverfringe.example/apply',
  fit_score: 82, fit_reasons: ['Clean set fits'], draft_kind: 'application_cheat_sheet', draft: 'Use bio_150.',
})

describe('validateOpportunity', () => {
  it('accepts a minimal record and applies defaults', () => {
    const result = validateOpportunity(valid())
    expect(result).toMatchObject({ ok: true, value: { calendar_conflict: false, source_urls: [], missing_assets: [], deadlines: [], deadline: null } })
  })
  it('trims text fields', () => {
    const result = validateOpportunity({ ...valid(), title: '  Spaced  ' })
    expect(result).toMatchObject({ ok: true, value: { title: 'Spaced' } })
  })
  it.each([
    ['unknown key', { surprise: 1 }, /unknown key/],
    ['http url', { submission_url: 'http://x.example/' }, /https/],
    ['bad url', { submission_url: 'nope' }, /valid URL/],
    ['http source url', { source_urls: ['http://x.example/'] }, /https/],
    ['bad date', { deadline: '2027-02-30' }, /ISO date/],
    ['non-ISO date', { event_start: '6/1/2027' }, /ISO date/],
    ['score too high', { fit_score: 101 }, /fit_score/],
    ['score fraction', { fit_score: 50.5 }, /fit_score/],
    ['no reasons', { fit_reasons: [] }, /fit_reasons/],
    ['four reasons', { fit_reasons: ['a', 'b', 'c', 'd'] }, /fit_reasons/],
    ['long draft', { draft: 'x'.repeat(6001) }, /draft/],
    ['empty draft', { draft: '   ' }, /draft/],
    ['bad type', { type: 'gig' }, /type/],
    ['bad draft kind', { draft_kind: 'tweet' }, /draft_kind/],
    ['negative fee', { fee_usd: -1 }, /fee_usd/],
    ['negative distance', { distance_miles: -1 }, /distance_miles/],
    ['distance past the limit', { distance_miles: 20001 }, /distance_miles/],
    ['distance as text', { distance_miles: '28 mi' }, /distance_miles/],
    ['bad tape id', { recommended_tape_id: 'abc' }, /recommended_tape_id/],
    ['unknown requirement key', { tape_requirements: { minutes: 5, loud: true } }, /unknown key/],
    ['no urls', { submission_url: undefined }, /submission_url or/],
    ['long title', { title: 'x'.repeat(201) }, /title/],
    ['bad contact method', { contact_method: 'carrier pigeon' }, /contact_method/],
    ['long contact detail', { contact_detail: 'x'.repeat(301) }, /contact_detail/],
    ['long recurrence', { recurrence: 'x'.repeat(201) }, /recurrence/],
  ])('rejects %s', (_name, patch, message) => {
    const result = validateOpportunity({ ...valid(), ...patch })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toMatch(message)
  })
  it('keeps distance_miles to one decimal, and leaves it null when not given', () => {
    expect(validateOpportunity({ ...valid(), distance_miles: 28.46 })).toMatchObject({ ok: true, value: { distance_miles: 28.5 } })
    expect(validateOpportunity({ ...valid(), distance_miles: 0 })).toMatchObject({ ok: true, value: { distance_miles: 0 } })
    expect(validateOpportunity(valid())).toMatchObject({ ok: true, value: { distance_miles: null } })
  })
  it('accepts a recurring show with a contact and no deadline', () => {
    const result = validateOpportunity({
      ...valid(), type: 'recurring_show', draft_kind: 'pitch_email', recurrence: 'Every 2nd Thursday, 8 pm',
      contact_name: ' Sam Host ', contact_role: 'Producer', contact_method: 'instagram', contact_detail: '@samhostcomedy', how_to_get_booked: 'DM a 5-minute clip',
    })
    expect(result).toMatchObject({ ok: true, value: { type: 'recurring_show', contact_name: 'Sam Host', contact_method: 'instagram', recurrence: 'Every 2nd Thursday, 8 pm', deadline: null } })
  })
  it('defaults contact fields to null', () => {
    expect(validateOpportunity(valid())).toMatchObject({ ok: true, value: { contact_name: null, contact_method: null, how_to_get_booked: null, recurrence: null } })
  })
  it('accepts a source url instead of a submission url', () => {
    expect(validateOpportunity({ ...valid(), submission_url: undefined, source_urls: ['https://a.example/'] }).ok).toBe(true)
  })
  it('rejects non-objects', () => {
    expect(validateOpportunity('x').ok).toBe(false)
    expect(validateOpportunity([]).ok).toBe(false)
  })
})

describe('validateSaveInput', () => {
  it('accepts an empty list with a summary', () => {
    expect(validateSaveInput({ run_id: 3, opportunities: [], summary: 'Profile missing.' })).toMatchObject({ ok: true, value: { run_id: 3, summary: 'Profile missing.' } })
  })
  it('rejects bad run ids, too many items and extra keys', () => {
    expect(validateSaveInput({ run_id: '3', opportunities: [] }).ok).toBe(false)
    expect(validateSaveInput({ run_id: 3, opportunities: Array(26).fill({}) }).ok).toBe(false)
    expect(validateSaveInput({ run_id: 3, opportunities: [], owner_id: 'x' }).ok).toBe(false)
  })
})

describe('isIsoDate', () => {
  it('checks real calendar dates', () => {
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2027-02-29')).toBe(false)
  })
})
