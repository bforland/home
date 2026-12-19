import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { cleanTitle } from '../lib/bits'
import { pickerSections, type PickerBit } from '../lib/bitPicker'
import { Icon } from './Icon'

// Choosing a bit from a list that may run to hundreds: a button that opens a searchable sheet.
// It opens near the top of the screen so a phone keyboard doesn't cover the results.
export function BitPicker({ bits, value, onPick, onCreate, inSetIds, allowNone = false, noneLabel = 'Not a bit', placeholder = 'Choose a bit…', label }: {
  bits: PickerBit[]
  value: string | null
  onPick: (bitId: string | null) => void
  onCreate?: (title: string) => Promise<void>
  inSetIds?: Set<string>
  allowNone?: boolean
  noneLabel?: string
  placeholder?: string
  label: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const current = bits.find(bit => bit.id === value)

  useEffect(() => {
    if (!open) return
    // Type straight away with a keyboard; on a phone, show the list first and search on a tap.
    if (window.matchMedia?.('(pointer: fine)').matches) searchRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  function close() {
    setOpen(false)
    setQuery('')
    setError('')
    triggerRef.current?.focus()
  }
  function pick(bitId: string | null) { close(); if (bitId !== value) onPick(bitId) }
  async function create() {
    const title = cleanTitle(query)
    if (!title || !onCreate) return
    setCreating(true)
    try { await onCreate(title); close() } catch (createError) { setError(createError instanceof Error ? createError.message : String(createError)) } finally { setCreating(false) }
  }

  const sections = pickerSections(bits, { query, inSetIds })
  const typed = cleanTitle(query)
  const canCreate = Boolean(onCreate && typed && !sections.exact)
  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') { event.preventDefault(); close() }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (sections.results[0]) pick(sections.results[0].id)
      else if (canCreate) void create()
    }
  }
  const option = (bit: PickerBit, note?: string) => <li key={bit.id}>
    <button type="button" className="bit-option" aria-current={bit.id === value || undefined} onClick={() => pick(bit.id)}>
      <span>{bit.title}</span>{bit.id === value ? <span className="bit-option-note">Current</span> : note && <span className="bit-option-note">{note}</span>}
    </button></li>

  return <>
    <button ref={triggerRef} type="button" className={`bit-picker-trigger${current ? '' : ' empty'}`} aria-haspopup="dialog" aria-label={`${label}: ${current?.title ?? (allowNone ? noneLabel : placeholder)}`} onClick={() => setOpen(true)}>
      <span>{current?.title ?? (allowNone ? noneLabel : placeholder)}</span><Icon name="arrow_drop_down" />
    </button>
    {open && createPortal(<div className="bit-sheet-backdrop" onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div className="bit-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={event => { if (event.key === 'Escape') close() }}>
        <div className="bit-sheet-head">
          <h2 id={titleId}>{label}</h2>
          <button type="button" className="link-button" onClick={close}>Cancel</button>
        </div>
        <input ref={searchRef} type="search" className="bit-sheet-search" value={query} placeholder={`Search ${bits.length} bit${bits.length === 1 ? '' : 's'}${onCreate ? ' or name a new one' : ''}`}
          aria-label="Search bits" enterKeyHint="go" autoComplete="off" onChange={event => setQuery(event.target.value)} onKeyDown={onSearchKey} />
        <div className="bit-sheet-body">
          {!typed && allowNone && <ul className="bit-options"><li>
            <button type="button" className="bit-option none" aria-current={value === null || undefined} onClick={() => pick(null)}>
              <span>{noneLabel}</span>{value === null && <span className="bit-option-note">Current</span>}</button></li></ul>}
          {sections.inSet.length > 0 && <><h3>In this set</h3><ul className="bit-options">{sections.inSet.map(bit => option(bit))}</ul></>}
          {sections.recent.length > 0 && <><h3>Run lately</h3><ul className="bit-options">{sections.recent.map(bit => option(bit))}</ul></>}
          {!typed && <p className="bit-sheet-hint">Type to search all {bits.length} bits{onCreate ? ', or to name a new one' : ''}.</p>}
          {typed && <>
            {sections.results.length > 0 && <ul className="bit-options">{sections.results.map(bit => option(bit))}</ul>}
            {sections.more > 0 && <p className="bit-sheet-hint">{sections.more} more; keep typing to narrow it down.</p>}
            {!sections.results.length && !canCreate && <p className="bit-sheet-hint">No bits match.</p>}
            {canCreate && <ul className="bit-options"><li><button type="button" className="bit-option create" disabled={creating} onClick={() => void create()}>
              <span>{creating ? 'Adding…' : `+ New bit “${typed}”`}</span></button></li></ul>}
          </>}
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    </div>, document.body)}
  </>
}
