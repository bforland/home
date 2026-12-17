import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildHeatmap, describeDay, heatmapStartDate, monthRows, type HeatmapSet } from '../lib/heatmap'
import { fetchSetsForHeatmap } from '../lib/setsApi'

const CELL = 11
const GAP = 2
const PITCH = CELL + GAP
const LEFT = 28
const TOP = 14
const DAYS = 31
const DAY_LABELS = [1, 5, 10, 15, 20, 25, 30]

export function ActivityHeatmap() {
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])
  const [sets, setSets] = useState<HeatmapSet[] | null>(null)
  const [error, setError] = useState('')
  const [now] = useState(() => new Date())
  useEffect(() => {
    let active = true
    void fetchSetsForHeatmap(heatmapStartDate(now, timeZone)).then(rows => { if (active) setSets(rows) })
      .catch((loadError: unknown) => { if (active) setError(String(loadError)) })
    return () => { active = false }
  }, [now, timeZone])
  const heatmap = useMemo(() => buildHeatmap(sets ?? [], now, timeZone), [sets, now, timeZone])

  const months = useMemo(() => monthRows(heatmap, now, timeZone), [heatmap, now, timeZone])
  const width = LEFT + DAYS * PITCH
  const height = TOP + months.length * PITCH
  const daysWithSets = heatmap.weeks.flat().filter(day => day.count > 0)

  return <section className="activity-heatmap" aria-label="Activity over the last year">
    {error && <p role="alert">{error}</p>}
    <div className="heatmap-scroll">
      <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Sets per day, last 12 months">
        <defs><linearGradient id="heat-show-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--gold-1)" /><stop offset="0.5" stopColor="var(--gold-2)" /><stop offset="1" stopColor="var(--gold-3)" />
        </linearGradient></defs>
        {DAY_LABELS.map(dayNumber => <text key={dayNumber} x={LEFT + (dayNumber - 1) * PITCH + CELL / 2} y={9} textAnchor="middle" className="heatmap-label">{dayNumber}</text>)}
        {months.map((month, row) => <text key={month.key} x={0} y={TOP + row * PITCH + CELL - 2} className="heatmap-label">{month.label}</text>)}
        {months.map((month, row) => month.days.map((day, column) => {
          const description = describeDay(day)
          const x = LEFT + column * PITCH
          const y = TOP + row * PITCH
          const cell = <>
            <title>{description}</title>
            <rect x={x - GAP / 2} y={y - GAP / 2} width={PITCH} height={PITCH} fill="transparent" />
            <rect x={x} y={y} width={CELL} height={CELL} rx={2} className={day.hasShow ? 'heat-cell heat-show' : `heat-cell heat-${day.level}`} />
          </>
          return day.count > 0
            ? <Link key={day.date} to="/" aria-label={description}>{cell}</Link>
            : <g key={day.date} tabIndex={0} role="img" aria-label={description}>{cell}</g>
        }))}
      </svg>
    </div>
    <div className="heatmap-legend">
      <span>Less</span>{[0, 1, 2, 3].map(level => <i key={level} className={`heat-swatch heat-${level}`} />)}<span>More</span>
      <i className="heat-swatch heat-show" /><span>Show</span>
    </div>
    <p className="heatmap-total">{sets === null && !error ? 'Loading activity…' : `${heatmap.totalSets} set${heatmap.totalSets === 1 ? '' : 's'} in the last year · ${heatmap.totalShows} show${heatmap.totalShows === 1 ? '' : 's'}`}</p>
    <div className="visually-hidden"><table><caption>Days with sets in the last year</caption>
      <thead><tr><th>Day</th><th>Details</th></tr></thead>
      <tbody>{daysWithSets.map(day => <tr key={day.date}><th>{day.date}</th><td>{describeDay(day)}</td></tr>)}</tbody></table></div>
  </section>
}
