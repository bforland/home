import { describe, expect, it } from 'vitest'
import { defaultGoalYear, goalYears, goalsForYear, parseGoalLines } from './goals'

describe('parseGoalLines', () => {
  it('splits a pasted list and strips bullets', () => {
    expect(parseGoalLines('• Bug open mic\n• 1 Festival\n\n- Do Nerd Night\n* Weekly short, reel, tiktok\n2. 200 Open mics\n  30 minutes material I am happy with  ')).toEqual([
      'Bug open mic', '1 Festival', 'Do Nerd Night', 'Weekly short, reel, tiktok', '200 Open mics', '30 minutes material I am happy with',
    ])
  })
  it('keeps numbers that are part of the goal', () => {
    expect(parseGoalLines('200 Open mics')).toEqual(['200 Open mics'])
    expect(parseGoalLines('1 Paid show')).toEqual(['1 Paid show'])
  })
  it('ignores blank input', () => {
    expect(parseGoalLines('  \n • \n')).toEqual([])
  })
})

describe('defaultGoalYear', () => {
  it('shows the latest year with goals', () => {
    expect(defaultGoalYear([{ year: 2026 }, { year: 2027 }], '2027-06-01')).toBe(2027)
  })
  it('with none, uses this year, or next year in December', () => {
    expect(defaultGoalYear([], '2027-06-01')).toBe(2027)
    expect(defaultGoalYear([], '2026-12-17')).toBe(2027)
  })
})

describe('goalYears and goalsForYear', () => {
  it('lists years newest first, including this year and next', () => {
    expect(goalYears([{ year: 2025 }, { year: 2027 }], '2026-12-17')).toEqual([2027, 2026, 2025])
  })
  it('keeps one year in position order', () => {
    const goals = [
      { id: 'b', year: 2027, position: 1, created_at: '1' }, { id: 'x', year: 2026, position: 0, created_at: '1' },
      { id: 'a', year: 2027, position: 0, created_at: '2' }, { id: 'c', year: 2027, position: 1, created_at: '3' },
    ]
    expect(goalsForYear(goals, 2027).map(goal => goal.id)).toEqual(['a', 'b', 'c'])
  })
})
