// What the bit picker shows: without a search, this set's bits and the ones run lately; with a
// search, every bit whose title has all the words typed, best matches first.

export interface PickerBit { id: string; title: string; lastRunAt?: string | null }

const words = (text: string) => text.toLocaleLowerCase().split(/\s+/).filter(Boolean)

function score(title: string, query: string[]) {
  const lower = title.toLocaleLowerCase()
  if (!query.every(word => lower.includes(word))) return -1
  const joined = query.join(' ')
  if (lower === joined) return 3
  if (lower.startsWith(joined)) return 2
  return words(lower).some(word => word.startsWith(query[0])) ? 1 : 0
}

export function pickerSections(bits: PickerBit[], { query = '', inSetIds = new Set<string>(), recentCount = 8, resultLimit = 40 }:
  { query?: string; inSetIds?: Set<string>; recentCount?: number; resultLimit?: number } = {}) {
  const terms = words(query)
  if (terms.length) {
    const results = bits.map(bit => ({ bit, rank: score(bit.title, terms) }))
      .filter(entry => entry.rank >= 0)
      .sort((left, right) => right.rank - left.rank || left.bit.title.localeCompare(right.bit.title))
      .map(entry => entry.bit)
    return {
      inSet: [], recent: [],
      results: results.slice(0, resultLimit),
      more: Math.max(0, results.length - resultLimit),
      exact: bits.some(bit => bit.title.toLocaleLowerCase() === terms.join(' ')),
    }
  }
  const inSet = bits.filter(bit => inSetIds.has(bit.id))
  const recent = bits.filter(bit => !inSetIds.has(bit.id) && bit.lastRunAt)
    .sort((left, right) => (right.lastRunAt ?? '').localeCompare(left.lastRunAt ?? ''))
    .slice(0, recentCount)
  return { inSet, recent, results: [], more: 0, exact: false }
}
