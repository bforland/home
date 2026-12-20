import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { GoalRow } from '../lib/database'
import { defaultGoalYear, goalYears, goalsForYear, parseGoalLines } from '../lib/goals'
import { addGoals, deleteGoal, fetchGoals, updateGoal } from '../lib/goalsApi'
import { localToday } from '../lib/opportunities'
import { useCached } from '../lib/useCached'
import { deleteWithUndo, useHiddenRows } from '../lib/snackbar'
import { haptic } from '../lib/haptics'
import { Icon } from './Icon'

// Grows a textarea to fit its text, so long goals wrap instead of being cut off.
function useAutosize(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight + 2}px`
  }, [value])
  return ref
}

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

function GoalItem({ goal, onChange, onDelete, onError }: { goal: GoalRow; onChange: (goal: GoalRow) => void; onDelete: () => void; onError: (message: string) => void }) {
  const [text, setText] = useState(goal.text)
  const textRef = useAutosize(text)
  useEffect(() => setText(goal.text), [goal.text])
  const done = goal.done_at !== null
  async function toggle() {
    haptic()
    const next = { ...goal, done_at: done ? null : new Date().toISOString() }
    onChange(next)
    try { await updateGoal(goal.id, { done_at: next.done_at }) } catch (error) { onChange(goal); onError(errorText(error)) }
  }
  async function saveText() {
    const trimmed = text.trim()
    if (trimmed === goal.text) return
    if (!trimmed) { setText(goal.text); return }
    onChange({ ...goal, text: trimmed })
    try { await updateGoal(goal.id, { text: trimmed }) } catch (error) { onChange(goal); onError(errorText(error)) }
  }
  return <li className={done ? 'goal-item done' : 'goal-item'}>
    <label className="checkbox-target"><input type="checkbox" checked={done} onChange={() => void toggle()} aria-label={`Done: ${goal.text}`} /></label>
    <textarea ref={textRef} rows={1} className="goal-text" value={text} maxLength={300} aria-label="Goal" onChange={event => setText(event.target.value)}
      onBlur={() => void saveText()} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }} />
    <button type="button" className="goal-delete" aria-label={`Delete goal: ${goal.text}`} onClick={onDelete}><Icon name="close" size={20} /></button>
  </li>
}

export function Goals() {
  const today = localToday()
  const { data, error: loadError, loading, refresh, update } = useCached('goals', fetchGoals)
  const hidden = useHiddenRows()
  const goals = (data ?? []).filter(goal => !hidden.has(goal.id))
  const setGoals = (change: (rows: GoalRow[]) => GoalRow[]) => update(rows => change(rows ?? []))
  const [year, setYear] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const draftRef = useAutosize(draft)
  const [actionError, setError] = useState('')
  const error = actionError || loadError
  const reload = async () => { await refresh(); setError('') }

  const shownYear = year ?? defaultGoalYear(goals, today)
  const list = goalsForYear(goals, shownYear)
  const doneCount = list.filter(goal => goal.done_at).length

  async function add(event?: FormEvent) {
    event?.preventDefault()
    const texts = parseGoalLines(draft)
    if (texts.length === 0) return
    try {
      await addGoals(shownYear, texts, list.reduce((max, goal) => Math.max(max, goal.position + 1), 0))
      setDraft(''); await reload()
    } catch (addError) { setError(errorText(addError)) }
  }
  function onDraftKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void add() }
  }
  function remove(goal: GoalRow) {
    deleteWithUndo({ ids: [goal.id], text: 'Goal deleted', commit: () => deleteGoal(goal.id), onCommitted: () => setGoals(rows => rows.filter(row => row.id !== goal.id)) })
  }

  return <details className="panel goals">
    <summary><h2>Goals for {shownYear}</h2>
      <span className="goals-count">{loading ? 'Loading…' : list.length === 0 ? 'None yet' : `${doneCount} of ${list.length} done`}</span></summary>
    <div className="goals-body">
      {list.length > 0 && <ul className="goal-list">{list.map(goal => <GoalItem key={goal.id} goal={goal}
        onChange={next => setGoals(rows => rows.map(row => row.id === next.id ? next : row))}
        onDelete={() => remove(goal)} onError={setError} />)}</ul>}
      <form onSubmit={event => void add(event)} className="goal-add" noValidate>
        <label>Add a goal<textarea ref={draftRef} rows={1} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={onDraftKey}
          placeholder="Type one, or paste a list" /></label>
        <button type="submit" disabled={!draft.trim()}>Add</button>
      </form>
      <label className="goals-year">Year<select value={shownYear} onChange={event => setYear(Number(event.target.value))}>
        {goalYears(goals, today).map(option => <option key={option} value={option}>{option}</option>)}</select></label>
      {error && <p role="alert">{error}</p>}
    </div>
  </details>
}
