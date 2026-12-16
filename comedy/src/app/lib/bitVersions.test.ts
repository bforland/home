import { describe, expect, it } from 'vitest'
import { changeSummary, defaultComparison, orderVersions, previousVersion, versionKind, versionPlace, type BitVersionRow } from './bitVersions'

const version = (id: string, written_on: string, extra: Partial<BitVersionRow> = {}): BitVersionRow => ({
  id, bit_id: 'bit', set_id: null, label: null, body: 'one two three', written_on, spans: null, source: 'claude',
  needs_review: false, created_at: `${written_on}T12:00:00Z`, updated_at: `${written_on}T12:00:00Z`, set: null, ...extra,
})

const nov = version('nov', '2026-11-08')
const dec3 = version('dec3', '2026-12-03')
const dec10 = version('dec10', '2026-12-10')
const draft = version('draft', '2026-12-12', { label: 'Tighter opener' })
const all = [dec3, draft, nov, dec10]

describe('orderVersions', () => {
  it('pins the starred version and sorts the rest newest first', () => {
    const { starred, others } = orderVersions(all, 'dec3')
    expect(starred).toBe(dec3)
    expect(others.map(entry => entry.id)).toEqual(['draft', 'dec10', 'nov'])
  })

  it('sorts everything when nothing is starred', () => {
    expect(orderVersions(all, null).others.map(entry => entry.id)).toEqual(['draft', 'dec10', 'dec3', 'nov'])
  })
})

describe('comparisons', () => {
  it('finds the version before', () => {
    expect(previousVersion(all, dec10)).toBe(dec3)
    expect(previousVersion(all, nov)).toBeNull()
  })

  it('compares with the starred version, or with the previous one for the starred version itself', () => {
    expect(defaultComparison(all, dec10, 'nov')).toBe(nov)
    expect(defaultComparison(all, dec3, 'dec3')).toBe(nov)
    expect(defaultComparison(all, dec10, null)).toBe(dec3)
  })

  it('summarises the change', () => {
    expect(changeSummary({ ...dec10, body: 'one two three four' }, dec3)).toMatch(/^\+1 −0 words vs /)
    expect(changeSummary(dec10, dec3)).toMatch(/^Same as /)
    expect(changeSummary(nov, null)).toBe('First version')
  })
})

describe('labels', () => {
  it('names drafts and performances', () => {
    expect(versionKind(draft)).toBe('Draft')
    expect(versionPlace(draft)).toBe('Tighter opener')
    const show = version('show', '2026-12-10', { set_id: 's', set: { id: 's', performed_at: '2026-12-10T03:00:00Z', kind: 'show', recorder_share_url: null, venue: { name: 'Rotating Tap' }, listing: null } })
    expect(versionKind(show)).toBe('Show')
    expect(versionPlace(show)).toBe('Rotating Tap')
  })
})
