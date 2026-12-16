import { describe, expect, it } from 'vitest'
import { pickerSections, type PickerBit } from './bitPicker'

const bits: PickerBit[] = [
  { id: 'a', title: 'Airport TSA', lastRunAt: '2026-12-01' },
  { id: 'd', title: 'Dog groomer', lastRunAt: '2026-12-10' },
  { id: 't', title: "Dad's truck", lastRunAt: '2026-11-01' },
  { id: 's', title: 'Sourdough roommate', lastRunAt: null },
  { id: 'g', title: 'Grooming tips', lastRunAt: '2026-12-12' },
]

describe('pickerSections', () => {
  it('shows this set and recent bits when nothing is typed', () => {
    const result = pickerSections(bits, { inSetIds: new Set(['d']), recentCount: 2 })
    expect(result.inSet.map(bit => bit.id)).toEqual(['d'])
    expect(result.recent.map(bit => bit.id)).toEqual(['g', 'a'])
    expect(result.results).toEqual([])
  })
  it('finds bits by every word typed, best matches first', () => {
    expect(pickerSections(bits, { query: 'groom' }).results.map(bit => bit.id)).toEqual(['g', 'd'])
    expect(pickerSections(bits, { query: 'room' }).results.map(bit => bit.id)).toEqual(['s', 'd', 'g'])
    expect(pickerSections(bits, { query: 'dog gro' }).results.map(bit => bit.id)).toEqual(['d'])
  })
  it('says whether the typed name already exists and how many are hidden', () => {
    expect(pickerSections(bits, { query: 'airport tsa' }).exact).toBe(true)
    expect(pickerSections(bits, { query: 'airport' }).exact).toBe(false)
    expect(pickerSections(bits, { query: 'o', resultLimit: 2 }).more).toBe(2)
  })
})
