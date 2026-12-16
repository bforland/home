import { describe, expect, it } from 'vitest'
import {
  buildBitTree, insertAfter, newRow, outlineToItems, parentTitleFor, removeAt, setBitsToOutline, setLevel, suggestionsFor, type BitRow,
} from './bits'

const bit = (id: string, title: string, parent_id: string | null = null): BitRow => ({ id, title, parent_id, notes: null, created_at: '2026-12-01T00:00:00Z' })
const rows = (...items: [string, 0 | 1][]) => items.map(([title, level]) => newRow(level, title))

describe('outline editing', () => {
  it('never lets the first row be a sub-bit', () => {
    expect(setLevel(rows(['Airport', 0]), 0, 1)[0].level).toBe(0)
    expect(removeAt(rows(['Airport', 0], ['TSA guy', 1]), 0)[0].level).toBe(0)
  })
  it('indents and outdents', () => {
    const outline = rows(['Airport', 0], ['TSA guy', 0])
    expect(setLevel(outline, 1, 1)[1].level).toBe(1)
    expect(setLevel(setLevel(outline, 1, 1), 1, 0)[1].level).toBe(0)
  })
  it('inserts after a row', () => {
    const outline = insertAfter(rows(['A', 0], ['C', 0]), 0, newRow(0, 'B'))
    expect(outline.map(row => row.title)).toEqual(['A', 'B', 'C'])
  })
  it('saves tidy titles and drops blank rows', () => {
    expect(outlineToItems(rows(['  Airport  ', 0], ['', 1], ['TSA   guy', 1], ['', 0]))).toEqual([
      { title: 'Airport', level: 0 }, { title: 'TSA guy', level: 1 },
    ])
  })
  it('finds the bit a sub-bit belongs to', () => {
    const outline = rows(['Airport', 0], ['TSA guy', 1], ['Pilot', 1], ['Dating apps', 0])
    expect(parentTitleFor(outline, 2)).toBe('Airport')
    expect(parentTitleFor(outline, 0)).toBeNull()
  })
  it('rebuilds an outline from saved rows in position order', () => {
    const outline = setBitsToOutline([
      { position: 1, bit: { title: 'TSA guy', parent_id: 'a' } },
      { position: 0, bit: { title: 'Airport', parent_id: null } },
    ])
    expect(outline.map(row => [row.title, row.level])).toEqual([['Airport', 0], ['TSA guy', 1]])
  })
})

describe('suggestionsFor', () => {
  const bits = [bit('a', 'Airport'), bit('d', 'Dating apps'), bit('t', 'TSA guy', 'a'), bit('h', 'Hinge bios', 'd')]
  it('suggests bits for a bit row', () => {
    expect(suggestionsFor(bits, rows(['', 0]), 0)).toEqual(['Airport', 'Dating apps'])
  })
  it("suggests the parent's sub-bits first for a sub-bit row", () => {
    expect(suggestionsFor(bits, rows(['airport', 0], ['', 1]), 1)).toEqual(['TSA guy', 'Hinge bios'])
  })
})

describe('buildBitTree', () => {
  const bits = [bit('a', 'Airport'), bit('d', 'Dating apps'), bit('t', 'TSA guy', 'a'), bit('p', 'Pilot', 'a')]
  const usage = [
    { bit_id: 'a', times_run: 3, first_run_at: '2026-11-01T03:00:00Z', last_run_at: '2026-12-10T03:00:00Z' },
    { bit_id: 'd', times_run: 1, first_run_at: '2026-12-14T03:00:00Z', last_run_at: '2026-12-14T03:00:00Z' },
    { bit_id: 't', times_run: 2, first_run_at: '2026-11-01T03:00:00Z', last_run_at: '2026-12-10T03:00:00Z' },
  ]
  it('nests sub-bits under their bit, most recently run first', () => {
    const tree = buildBitTree(bits, usage)
    expect(tree.map(node => node.title)).toEqual(['Dating apps', 'Airport'])
    expect(tree[1].children.map(child => [child.title, child.times_run])).toEqual([['TSA guy', 2], ['Pilot', 0]])
  })
  it('searches bits and sub-bits', () => {
    expect(buildBitTree(bits, usage, 'tsa').map(node => [node.title, node.children.map(child => child.title)])).toEqual([['Airport', ['TSA guy']]])
    expect(buildBitTree(bits, usage, 'dating').map(node => node.title)).toEqual(['Dating apps'])
  })
})
