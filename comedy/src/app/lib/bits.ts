// Pure helpers for bits: the per-set outline editor and the global bit list.

export interface BitRow { id: string; title: string; parent_id: string | null; notes: string | null; created_at: string; starred_version_id?: string | null }
export interface BitUsageRow { bit_id: string; times_run: number; first_run_at: string | null; last_run_at: string | null; draft_count?: number }
export interface BitWithUsage extends BitRow { times_run: number; last_run_at: string | null; draft_count?: number }
export interface BitTreeNode extends BitWithUsage { children: BitWithUsage[] }

export type OutlineLevel = 0 | 1
export interface OutlineRow { key: string; title: string; level: OutlineLevel }

let keyCounter = 0
export const newRowKey = () => `row-${Date.now().toString(36)}-${(keyCounter += 1)}`
export const newRow = (level: OutlineLevel = 0, title = ''): OutlineRow => ({ key: newRowKey(), title, level })

// A sub-bit needs a bit above it, so the first row is always a bit.
export function fixLevels(rows: OutlineRow[]): OutlineRow[] {
  return rows.map((row, index) => (index === 0 && row.level === 1 ? { ...row, level: 0 } : row))
}

export function setLevel(rows: OutlineRow[], index: number, level: OutlineLevel): OutlineRow[] {
  if (index < 0 || index >= rows.length || (level === 1 && index === 0)) return rows
  return rows.map((row, rowIndex) => (rowIndex === index ? { ...row, level } : row))
}

export function insertAfter(rows: OutlineRow[], index: number, row: OutlineRow): OutlineRow[] {
  return fixLevels([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)])
}

export function removeAt(rows: OutlineRow[], index: number): OutlineRow[] {
  return fixLevels(rows.filter((_, rowIndex) => rowIndex !== index))
}

export const cleanTitle = (title: string) => title.replace(/\s+/g, ' ').trim()

// What gets saved: blank rows dropped, titles tidied, first row a bit.
export function outlineToItems(rows: OutlineRow[]): { title: string; level: OutlineLevel }[] {
  return fixLevels(rows.map(row => ({ ...row, title: cleanTitle(row.title) })).filter(row => row.title))
    .map(({ title, level }) => ({ title, level }))
}

export function setBitsToOutline(rows: { position: number; bit: { title: string; parent_id: string | null } | null }[]): OutlineRow[] {
  return fixLevels([...rows].sort((a, b) => a.position - b.position)
    .filter(row => row.bit)
    .map(row => newRow(row.bit!.parent_id ? 1 : 0, row.bit!.title)))
}

// The bit a sub-bit row belongs to: the nearest bit row above it.
export function parentTitleFor(rows: OutlineRow[], index: number): string | null {
  for (let rowIndex = index - 1; rowIndex >= 0; rowIndex -= 1) if (rows[rowIndex].level === 0) return cleanTitle(rows[rowIndex].title) || null
  return null
}

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

// Autocomplete: bit titles for a bit row; for a sub-bit row, that bit's sub-bits first, then every other sub-bit title.
export function suggestionsFor(bits: BitRow[], rows: OutlineRow[], index: number): string[] {
  const row = rows[index]
  if (!row || row.level === 0) return bits.filter(bit => !bit.parent_id).sort(byTitle).map(bit => bit.title)
  const parentTitle = parentTitleFor(rows, index)?.toLowerCase()
  const parent = bits.find(bit => !bit.parent_id && bit.title.toLowerCase() === parentTitle)
  const own = bits.filter(bit => parent && bit.parent_id === parent.id).sort(byTitle).map(bit => bit.title)
  const others = bits.filter(bit => bit.parent_id && !own.some(title => title.toLowerCase() === bit.title.toLowerCase())).sort(byTitle).map(bit => bit.title)
  return [...new Set([...own, ...others])]
}

// The global list: bits with their sub-bits nested, most recently run first.
export function buildBitTree(bits: BitRow[], usage: BitUsageRow[], query = ''): BitTreeNode[] {
  const usageById = new Map(usage.map(row => [row.bit_id, row]))
  const withUsage = (bit: BitRow): BitWithUsage => ({ ...bit, times_run: usageById.get(bit.id)?.times_run ?? 0, last_run_at: usageById.get(bit.id)?.last_run_at ?? null, draft_count: usageById.get(bit.id)?.draft_count ?? 0 })
  const recentFirst = (a: BitWithUsage, b: BitWithUsage) =>
    (b.last_run_at ?? '').localeCompare(a.last_run_at ?? '') || b.times_run - a.times_run || byTitle(a, b)
  const needle = query.trim().toLowerCase()
  const matches = (bit: BitRow) => !needle || bit.title.toLowerCase().includes(needle)
  return bits.filter(bit => !bit.parent_id).map(bit => {
    const children = bits.filter(child => child.parent_id === bit.id).map(withUsage).sort(recentFirst)
    const shownChildren = matches(bit) ? children : children.filter(matches)
    return { ...withUsage(bit), children: shownChildren, visible: matches(bit) || shownChildren.length > 0 }
  }).filter(node => node.visible).map(({ visible: _visible, ...node }) => node).sort(recentFirst)
}
