import type { GoalRow } from './database'

// One goal per non-empty line, with any leading bullet ("•", "-", "*", "1.") removed, so a list can be pasted in.
export function parseGoalLines(text: string): string[] {
  return text.split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[•\-*–·▪◦]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .map(line => line.slice(0, 300))
}

// The year to show: the latest year that has goals; with none, the current year, or next year from December on.
export function defaultGoalYear(goals: Pick<GoalRow, 'year'>[], today: string): number {
  if (goals.length > 0) return Math.max(...goals.map(goal => goal.year))
  const [year, month] = today.split('-').map(Number)
  return month === 12 ? year + 1 : year
}

// Years in the picker: every year with goals, plus this year and next, newest first.
export function goalYears(goals: Pick<GoalRow, 'year'>[], today: string): number[] {
  const year = Number(today.slice(0, 4))
  return [...new Set([...goals.map(goal => goal.year), year, year + 1])].sort((a, b) => b - a)
}

export function goalsForYear<T extends Pick<GoalRow, 'year' | 'position' | 'created_at'>>(goals: T[], year: number): T[] {
  return goals.filter(goal => goal.year === year).sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
}
