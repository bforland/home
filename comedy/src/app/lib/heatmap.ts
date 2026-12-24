import type { SetKind } from './database'

export interface HeatmapSet { performed_at: string; kind: SetKind; venue?: { name: string } | null }
export interface HeatmapDay { date: string; count: number; level: 0 | 1 | 2 | 3; hasShow: boolean; labels: string[] }
export interface Heatmap { weeks: HeatmapDay[][]; totalSets: number; totalShows: number; startDate: string }

export const HEATMAP_WEEKS = 53
export const isShowKind = (kind: SetKind) => kind === 'show' || kind === 'showcase'

// "YYYY-MM-DD" of an instant in the given time zone (a 11:30 p.m. Denver set stays on its Denver day).
export function localDateKey(instant: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant)
}

function shiftDay(dateKey: string, days: number) {
  const shifted = new Date(`${dateKey}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

const weekday = (dateKey: string) => new Date(`${dateKey}T00:00:00Z`).getUTCDay() // 0 = Sunday

// First Sunday of the grid: 52 weeks before the Sunday that starts today's week.
export function heatmapStartDate(now: Date, timeZone: string) {
  const today = localDateKey(now, timeZone)
  return shiftDay(today, -weekday(today) - 7 * (HEATMAP_WEEKS - 1))
}

export function buildHeatmap(sets: HeatmapSet[], now: Date, timeZone: string): Heatmap {
  const today = localDateKey(now, timeZone)
  const startDate = heatmapStartDate(now, timeZone)
  const byDate = new Map<string, { count: number; hasShow: boolean; labels: string[] }>()
  let totalSets = 0
  let totalShows = 0
  for (const set of sets) {
    const performedAt = new Date(set.performed_at)
    if (performedAt.getTime() > now.getTime()) continue // Future-dated sets don't show.
    const date = localDateKey(performedAt, timeZone)
    if (date < startDate || date > today) continue
    const day = byDate.get(date) ?? { count: 0, hasShow: false, labels: [] }
    day.count += 1
    if (isShowKind(set.kind)) { day.hasShow = true; totalShows += 1 }
    const venueName = set.venue?.name
    if (venueName && !day.labels.includes(venueName)) day.labels.push(venueName)
    byDate.set(date, day)
    totalSets += 1
  }
  const weeks: HeatmapDay[][] = []
  for (let weekIndex = 0; weekIndex < HEATMAP_WEEKS; weekIndex += 1) {
    const week: HeatmapDay[] = []
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = shiftDay(startDate, weekIndex * 7 + dayIndex)
      if (date > today) break // Days after today are omitted.
      const found = byDate.get(date)
      const count = found?.count ?? 0
      week.push({ date, count, level: Math.min(count, 3) as 0 | 1 | 2 | 3, hasShow: found?.hasShow ?? false, labels: found?.labels ?? [] })
    }
    weeks.push(week)
  }
  return { weeks, totalSets, totalShows, startDate }
}

const AVERAGE_DAYS = 30

// Sets per 7 days, averaged over the 30 local days ending today. It rolls forward a day at a time.
export function weeklyAverage(heatmap: Heatmap) {
  const recentSets = heatmap.weeks.flat().slice(-AVERAGE_DAYS).reduce((total, day) => total + day.count, 0)
  return recentSets / AVERAGE_DAYS * 7
}

export function describeDay(day: HeatmapDay) {
  const dateText = new Date(`${day.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
  if (day.count === 0) return `${dateText} · No sets`
  return [dateText, `${day.count} set${day.count === 1 ? '' : 's'}`, day.hasShow && 'Show', day.labels.join(', ')].filter(Boolean).join(' · ')
}

export interface HeatmapMonth { key: string; label: string; days: HeatmapDay[] }

// The last 12 calendar months (oldest first), one row per month, one cell per day up to today.
export function monthRows(heatmap: Heatmap, now: Date, timeZone: string): HeatmapMonth[] {
  const today = localDateKey(now, timeZone)
  const byDate = new Map(heatmap.weeks.flat().map(day => [day.date, day]))
  const [year, month] = today.split('-').map(Number)
  const rows: HeatmapMonth[] = []
  for (let back = 11; back >= 0; back -= 1) {
    const first = new Date(Date.UTC(year, month - 1 - back, 1))
    const key = first.toISOString().slice(0, 7)
    const daysInMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
    const days: HeatmapDay[] = []
    for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
      const date = `${key}-${String(dayNumber).padStart(2, '0')}`
      if (date > today) break
      days.push(byDate.get(date) ?? { date, count: 0, level: 0, hasShow: false, labels: [] })
    }
    rows.push({ key, label: first.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), days })
  }
  return rows
}
