import { isShowKind } from './heatmap'
import type { SetKind } from './database'
import { diffCounts, diffWords } from './diff'

export interface VersionSet {
  id: string
  performed_at: string
  kind: SetKind
  recorder_share_url: string | null
  venue: { name: string } | null
  listing: { title: string } | null
  audio_path?: string | null
  transcript_words?: [number, number, number, number][] | null
}

export interface BitVersionRow {
  id: string
  bit_id: string
  set_id: string | null
  label: string | null
  body: string
  written_on: string
  spans: [number, number][] | null
  source: 'claude' | 'manual'
  needs_review: boolean
  created_at: string
  updated_at: string
  set: VersionSet | null
}

// Newest first: performances by their date, drafts by the date they were written.
export const byDateDesc = (left: BitVersionRow, right: BitVersionRow) =>
  right.written_on.localeCompare(left.written_on) || right.created_at.localeCompare(left.created_at)

export function orderVersions(versions: BitVersionRow[], starredId: string | null) {
  const starred = versions.find(version => version.id === starredId) ?? null
  return { starred, others: versions.filter(version => version !== starred).sort(byDateDesc) }
}

// The version performed or written just before this one, whatever is starred.
export function previousVersion(versions: BitVersionRow[], version: BitVersionRow): BitVersionRow | null {
  const sorted = [...versions].sort(byDateDesc)
  return sorted[sorted.indexOf(version) + 1] ?? null
}

// Compare against the starred version; the starred version itself is compared with the one before it.
export function defaultComparison(versions: BitVersionRow[], version: BitVersionRow, starredId: string | null): BitVersionRow | null {
  const starred = versions.find(candidate => candidate.id === starredId)
  return starred && starred !== version ? starred : previousVersion(versions, version)
}

const shortDate = (isoDate: string) => {
  const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const sameYear = year === new Date().getFullYear()
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

export const versionDate = (version: BitVersionRow) => shortDate(version.written_on)
export const versionPlace = (version: BitVersionRow) => version.set ? (version.set.venue?.name ?? version.set.listing?.title ?? 'Set') : (version.label ?? 'Draft')
export const versionTitle = (version: BitVersionRow) => `${versionDate(version)} · ${versionPlace(version)}`
export const versionKind = (version: BitVersionRow) => !version.set ? 'Draft' : isShowKind(version.set.kind) ? 'Show' : 'Open mic'

export function changeSummary(version: BitVersionRow, against: BitVersionRow | null): string {
  if (!against) return 'First version'
  const { added, removed } = diffCounts(diffWords(against.body, version.body))
  if (!added && !removed) return `Same as ${versionDate(against)}`
  return `+${added} −${removed} words vs ${versionDate(against)}`
}
