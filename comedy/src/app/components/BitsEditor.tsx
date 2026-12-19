import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  insertAfter, newRow, outlineToItems, removeAt, setBitsToOutline, setLevel, suggestionsFor, type BitRow, type OutlineRow,
} from '../lib/bits'
import { fetchBits, fetchSetBits, saveSetBits } from '../lib/bitsApi'
import { splitScheduler } from '../lib/autoSplit'
import { LoadingBar } from './LoadingBar'
import { markStale } from '../lib/useCached'
import { Icon } from './Icon'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

// The bits run in a set, as a two-level outline that saves itself. Enter adds a line, Tab (or →)
// makes it a sub-bit of the bit above, Backspace on an empty line removes it.
// With autoSplit, each saved change schedules splitting the set's transcript into bit versions.
export function BitsEditor({ setId, autoSplit = false }: { setId: string; autoSplit?: boolean }) {
  const [rows, setRows] = useState<OutlineRow[]>([])
  const [knownBits, setKnownBits] = useState<BitRow[]>([])
  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState('')
  const [focusIndex, setFocusIndex] = useState<number | null>(null)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const rowsRef = useRef(rows)
  const savedJson = useRef('[]')
  const saving = useRef(false)
  const saveAgain = useRef(false)
  rowsRef.current = rows

  useEffect(() => {
    let active = true
    void Promise.all([fetchSetBits(setId), fetchBits()]).then(([setBits, { bits }]) => {
      if (!active) return
      const outline = setBitsToOutline(setBits)
      savedJson.current = JSON.stringify(outlineToItems(outline))
      setRows(outline)
      setKnownBits(bits)
    }).catch((loadError: unknown) => { if (active) setError(loadError instanceof Error ? loadError.message : String(loadError)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [setId])

  // Leaving the set runs any pending split now rather than dropping it.
  useEffect(() => () => splitScheduler.flush(setId), [setId])

  useEffect(() => {
    if (focusIndex === null) return
    const input = inputs.current[focusIndex]
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length) }
    setFocusIndex(null)
  }, [focusIndex, rows])

  async function save() {
    if (saving.current) { saveAgain.current = true; return }
    const items = outlineToItems(rowsRef.current)
    const json = JSON.stringify(items)
    if (json === savedJson.current) return
    saving.current = true
    setSaveState('saving')
    try {
      await saveSetBits(setId, items)
      savedJson.current = json
      markStale('bits')
      setSaveState('saved')
      if (autoSplit) splitScheduler.schedule(setId)
      setError('')
      void fetchBits().then(({ bits }) => setKnownBits(bits)).catch(() => undefined)
    } catch (saveError) {
      setSaveState('error')
      setError(saveError instanceof Error ? saveError.message : String(saveError))
    } finally {
      saving.current = false
      if (saveAgain.current) { saveAgain.current = false; void save() }
    }
  }

  // Structural changes save right away; typing saves when the line loses focus.
  function change(next: OutlineRow[], focus: number | null = null, saveNow = false) {
    rowsRef.current = next
    setRows(next)
    if (focus !== null) setFocusIndex(focus)
    if (saveNow) void save()
  }

  function addRow(afterIndex: number, level = rows[afterIndex]?.level ?? 0) {
    change(insertAfter(rows, afterIndex, newRow(level)), afterIndex + 1)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number) {
    const row = rows[index]
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!row.title.trim() && row.level === 1) { change(setLevel(rows, index, 0), index, true); return } // Enter on an empty sub-bit steps back out.
      addRow(index)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      change(setLevel(rows, index, event.shiftKey ? 0 : 1), index, true)
    } else if (event.key === 'Backspace' && !row.title && rows.length > 0) {
      event.preventDefault()
      if (row.level === 1) change(setLevel(rows, index, 0), index, true)
      else change(removeAt(rows, index), Math.max(0, index - 1), true)
    }
  }

  const listId = (index: number) => `bit-suggestions-${setId}-${index}`
  return <section className="bits-editor" aria-labelledby={`bits-heading-${setId}`}>
    <div className="bits-editor-head"><h2 id={`bits-heading-${setId}`}>Bits</h2>
      <span className="bits-save-state" role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''}</span>
      <Link to="/bits">All bits</Link></div>
    {loading ? <LoadingBar label="Loading bits" /> : <ol className="bits-outline">
      {rows.map((row, index) => <li key={row.key} className={row.level === 1 ? 'bit-line sub-bit' : 'bit-line'}>
        <input ref={element => { inputs.current[index] = element }} value={row.title} list={listId(index)}
          aria-label={row.level === 1 ? `Sub-bit ${index + 1}` : `Bit ${index + 1}`} placeholder={row.level === 1 ? 'Sub-bit' : 'Bit'}
          enterKeyHint="next" autoCapitalize="sentences" maxLength={200}
          onChange={event => change(rows.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))}
          onKeyDown={event => onKeyDown(event, index)} onBlur={() => void save()} />
        <datalist id={listId(index)}>{suggestionsFor(knownBits, rows, index).map(title => <option key={title} value={title} />)}</datalist>
        <button type="button" className="bit-indent" disabled={index === 0}
          aria-label={row.level === 1 ? 'Make it a bit' : 'Make it a sub-bit'} title={row.level === 1 ? 'Make it a bit' : 'Make it a sub-bit'}
          onClick={() => change(setLevel(rows, index, row.level === 1 ? 0 : 1), null, true)}><Icon name={row.level === 1 ? 'arrow_back' : 'arrow_forward'} size={20} /></button>
        <button type="button" className="bit-remove" aria-label="Remove" title="Remove" onClick={() => change(removeAt(rows, index), null, true)}><Icon name="close" size={20} /></button>
      </li>)}
    </ol>}
    {!loading && <button type="button" className="bit-add" onClick={() => addRow(rows.length - 1, 0)}><Icon name="add" size={18} />Add bit</button>}
    {error && <p role="alert">{error}</p>}
  </section>
}
