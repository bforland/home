import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buildHeatmap, describeDay, heatmapStartDate, type HeatmapSet } from '../lib/heatmap'
import { fetchSetsForHeatmap } from '../lib/setsApi'

const CELL = 11
const GAP = 2
const PITCH = CELL + GAP
const LEFT = 30
const TOP = 18
const monthName = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })

export function ActivityHeatmap() {
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, [])
  const [sets, setSets] = useState<HeatmapSet[] | null>(null)
  const [error, setError] = useState('')
  const [now] = useState(() => new Date())
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    void fetchSetsForHeatmap(heatmapStartDate(now, timeZone)).then(rows => { if (active) setSets(rows) })
      .catch((loadError: unknown) => { if (active) setError(String(loadError)) })
    return () => { active = false }
  }, [now, timeZone])
  const heatmap = useMemo(() => buildHeatmap(sets ?? [], now, timeZone), [sets, now, timeZone])
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth }, [sets])

  const width = LEFT + heatmap.weeks.length * PITCH
  const height = TOP + 7 * PITCH
  let lastLabelColumn = -3
  const monthLabels = heatmap.weeks.flatMap((week, column) => {
    const month = monthName(week[0].date)
    const previous = column > 0 ? monthName(heatmap.weeks[column - 1][0].date) : ''
    if (month === previous || column - lastLabelColumn < 3) return []
    lastLabelColumn = column
    return [{ column, month }]
  })
  const daysWithSets = heatmap.weeks.flat().filter(day => day.count > 0)

  return <section className="activity-heatmap" aria-label="Activity over the last year">
    {error && <p role="alert">{error}</p>}
    <div className="heatmap-scroll" ref={scroller}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Sets per day, last 12 months">
        {monthLabels.map(({ column, month }) => <text key={column} x={LEFT + column * PITCH} y={11} className="heatmap-label">{month}</text>)}
        {[['Mon', 1], ['Wed', 3], ['Fri', 5]].map(([label, row]) => <text key={label} x={0} y={TOP + Number(row) * PITCH + CELL - 1} className="heatmap-label">{label}</text>)}
        {heatmap.weeks.map((week, column) => week.map((day, row) => {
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
