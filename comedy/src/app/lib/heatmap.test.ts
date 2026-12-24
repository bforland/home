import { describe, expect, it } from 'vitest'
import { buildHeatmap, describeDay, heatmapStartDate, monthRows, weeklyAverage, type HeatmapSet } from './heatmap'

const zone = 'America/Denver'
const now = new Date('2026-12-15T19:34:56Z') // Tuesday 12:34 in Denver
const at = (iso: string, kind: HeatmapSet['kind'] = 'open_mic', venue?: string): HeatmapSet => ({ performed_at: iso, kind, venue: venue ? { name: venue } : null })
const allDays = (sets: HeatmapSet[], when = now) => buildHeatmap(sets, when, zone).weeks.flat()
const dayOf = (sets: HeatmapSet[], date: string, when = now) => allDays(sets, when).find(day => day.date === date)!

describe('buildHeatmap layout', () => {
  it('is an empty year: 53 Sunday-first weeks ending with this week, days after today omitted', () => {
    const heatmap = buildHeatmap([], now, zone)
    expect(heatmap.weeks).toHaveLength(53)
    expect(heatmap.weeks.slice(0, 52).every(week => week.length === 7)).toBe(true)
    expect(heatmap.weeks[52].map(day => day.date)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15']) // Sun, Mon, Tue
    expect(heatmap.weeks[0][0].date).toBe('2025-12-14')
    expect(heatmap.weeks[0][0].date).toBe(heatmap.startDate)
    expect(heatmap.totalSets).toBe(0)
    expect(allDays([]).every(day => day.count === 0 && day.level === 0 && !day.hasShow)).toBe(true)
  })
  it('starts a new column on Sunday and keeps year end in one column', () => {
    const saturday = new Date('2027-01-02T20:00:00Z')
    const lastWeek = buildHeatmap([], saturday, zone).weeks[52]
    expect(lastWeek.map(day => day.date)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    const sunday = buildHeatmap([], new Date('2027-01-03T20:00:00Z'), zone).weeks
    expect(sunday[52].map(day => day.date)).toEqual(['2027-01-03'])
    expect(sunday[51]).toHaveLength(7)
  })
  it('computes the start date on its own', () => expect(heatmapStartDate(now, zone)).toBe('2025-12-14'))
})

describe('buildHeatmap counting', () => {
  it('caps levels at 3', () => {
    const sets = Array.from({ length: 5 }, (_, index) => at(`2026-12-10T0${index + 1}:00:00Z`))
    expect(dayOf(sets, '2026-12-09')).toMatchObject({ count: 5, level: 3 }) // 01:00-05:00Z is the evening before in Denver
    expect(dayOf([at('2026-12-10T18:00:00Z')], '2026-12-10').level).toBe(1)
    expect(dayOf([at('2026-12-10T18:00:00Z'), at('2026-12-10T20:00:00Z')], '2026-12-10').level).toBe(2)
    expect(dayOf([1, 2, 3].map(hour => at(`2026-12-10T1${hour}:00:00Z`)), '2026-12-10').level).toBe(3)
  })
  it('marks show days and counts showcase as a show', () => {
    const sets = [at('2026-12-10T18:00:00Z', 'open_mic'), at('2026-12-10T20:00:00Z', 'show', 'Comedy Works'), at('2026-12-11T18:00:00Z', 'showcase'), at('2026-12-12T18:00:00Z', 'other')]
    expect(dayOf(sets, '2026-12-10')).toMatchObject({ hasShow: true, count: 2 })
    expect(dayOf(sets, '2026-12-11').hasShow).toBe(true)
    expect(dayOf(sets, '2026-12-12').hasShow).toBe(false)
    const heatmap = buildHeatmap(sets, now, zone)
    expect(heatmap).toMatchObject({ totalSets: 4, totalShows: 2 })
  })
  it('puts a late-night Denver set on its Denver day, not the next UTC day', () => {
    const lateSet = at('2026-12-11T06:30:00Z') // 11:30 p.m. Dec 10 in Denver (UTC-7)
    expect(dayOf([lateSet], '2026-12-10').count).toBe(1)
    expect(dayOf([lateSet], '2026-12-11').count).toBe(0)
  })
  it('excludes future sets and sets before the grid', () => {
    const sets = [at('2026-12-15T20:00:00Z'), at('2026-12-20T18:00:00Z'), at('2025-12-13T18:00:00Z')]
    const heatmap = buildHeatmap(sets, now, zone)
    expect(heatmap.totalSets).toBe(0)
  })
  it('collects unique venue names for tooltips', () => {
    const sets = [at('2026-12-10T18:00:00Z', 'open_mic', 'Squire Lounge'), at('2026-12-10T20:00:00Z', 'show', 'Comedy Works'), at('2026-12-10T21:00:00Z', 'show', 'Comedy Works')]
    expect(dayOf(sets, '2026-12-10').labels).toEqual(['Squire Lounge', 'Comedy Works'])
  })
})

describe('weeklyAverage', () => {
  const average = (sets: HeatmapSet[]) => weeklyAverage(buildHeatmap(sets, now, zone))
  it('is sets per 7 days over the last 30', () => {
    expect(average([])).toBe(0)
    const everyOtherDay = Array.from({ length: 15 }, (_, index) => at(new Date(now.getTime() - index * 2 * 86_400_000).toISOString()))
    expect(average(everyOtherDay)).toBeCloseTo(3.5)
  })
  it('counts every set on a day, shows included', () => {
    expect(average([at('2026-12-10T18:00:00Z'), at('2026-12-10T20:00:00Z', 'show'), at('2026-12-15T18:00:00Z')])).toBeCloseTo(0.7)
  })
  it('covers 30 Denver days ending today: Nov 16 to Dec 15', () => {
    expect(average([at('2026-11-17T06:30:00Z')])).toBeCloseTo(7 / 30) // 11:30 p.m. Nov 16
    expect(average([at('2026-11-16T06:30:00Z')])).toBe(0) // 11:30 p.m. Nov 15
    expect(average([at('2026-12-15T20:00:00Z')])).toBe(0) // later today
  })
})

describe('describeDay', () => {
  it('reads like the tooltip in the plan', () => {
    const sets = [at('2026-12-12T18:00:00Z', 'show', 'Comedy Works'), at('2026-12-12T20:00:00Z', 'open_mic', 'Squire Lounge')]
    expect(describeDay(dayOf(sets, '2026-12-12'))).toBe('Sat, Dec 12 · 2 sets · Show · Comedy Works, Squire Lounge')
    expect(describeDay(dayOf([], '2026-12-12'))).toBe('Sat, Dec 12 · No sets')
    expect(describeDay(dayOf([at('2026-12-12T18:00:00Z')], '2026-12-12'))).toBe('Sat, Dec 12 · 1 set')
  })
})

describe('monthRows', () => {
  it('lays out the last 12 calendar months, oldest first, with days only up to today', () => {
    const sets: HeatmapSet[] = [{ performed_at: '2026-02-28T03:00:00Z', kind: 'show' }] // Feb 27 evening in Denver
    const rows = monthRows(buildHeatmap(sets, now, zone), now, zone)
    expect(rows.map(row => row.key)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(rows[0].label).toBe('Jan')
    expect(rows[1].days).toHaveLength(28)
    expect(rows[1].days[26]).toMatchObject({ date: '2026-02-27', count: 1, hasShow: true })
    expect(rows[11].days).toHaveLength(15)
    expect(rows[11].days.at(-1)?.date).toBe('2026-12-15')
  })
})
