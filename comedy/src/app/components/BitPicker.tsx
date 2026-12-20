import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { cleanTitle } from '../lib/bits'
import { pickerSections, type PickerBit } from '../lib/bitPicker'
import { Icon } from './Icon'

// Choosing a bit from a list that may run to hundreds: a button that opens a searchable modal bottom
// sheet (Material 3) on <dialog>, so Esc and Android's back gesture close it. The sheet is tall, with
// the search at its top, so a phone keyboard doesn't cover the first results. Drag the handle down,
// tap the scrim or Cancel to close it.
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
  // Mounted while open and through the closing slide.
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const sheetRef = useRef<HTMLDialogElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const current = bits.find(bit => bit.id === value)

  useLayoutEffect(() => {
    const sheet = sheetRef.current
    if (!open || !sheet || sheet.open) return
    // Type straight away with a keyboard; on a phone, show the list first and search on a tap, so
    // focus lands on the heading instead of opening the keyboard.
    const first = window.matchMedia?.('(pointer: fine)').matches ? searchRef.current : headingRef.current
    first?.setAttribute('autofocus', '')
    sheet.showModal()
  }, [open])

  // Starts the closing slide; the dialog's close event finishes up.
  function close() { sheetRef.current?.close() }
  function onClosed() {
    setQuery('')
    setError('')
    triggerRef.current?.focus()
    window.setTimeout(() => setOpen(false), 300)
  }
  function onScrim(event: { target: EventTarget; currentTarget: HTMLDialogElement; clientY: number }) {
    if (event.target === event.currentTarget && event.clientY < event.currentTarget.getBoundingClientRect().top) close()
  }
  // Dragging the handle (or the title row) down moves the sheet with the finger; let go past a
  // third of its height, or flick, and it closes. Otherwise it springs back.
  function onDragStart(start: ReactPointerEvent<HTMLDivElement>) {
    const sheet = sheetRef.current
    if (!sheet || start.button !== 0) return
    const handle = start.currentTarget
    let offset = 0
    let dragging = false
    let last = { y: start.clientY, at: start.timeStamp, speed: 0 }
    const move = (event: PointerEvent) => {
      offset = Math.max(0, event.clientY - start.clientY)
      if (!dragging && offset > 8) { dragging = true; sheet.classList.add('dragging'); handle.setPointerCapture?.(event.pointerId) }
      if (!dragging) return
      last = { y: event.clientY, at: event.timeStamp, speed: (event.clientY - last.y) / Math.max(1, event.timeStamp - last.at) }
      sheet.style.transform = `translateY(${offset}px)`
    }
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      if (!dragging) return
      sheet.classList.remove('dragging')
      sheet.style.transform = ''
      if (offset > sheet.offsetHeight / 3 || last.speed > 0.5) close()
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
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
    {open && createPortal(<dialog ref={sheetRef} className="bit-sheet" aria-labelledby={titleId} onClose={onClosed} onClick={onScrim}>
        <div className="bit-sheet-grab" onPointerDown={onDragStart}>
          <span className="sheet-handle" aria-hidden="true" />
          <div className="bit-sheet-head">
            <h2 id={titleId} ref={headingRef} tabIndex={-1}>{label}</h2>
            <button type="button" className="text-button" onClick={close}>Cancel</button>
          </div>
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
    </dialog>, document.body)}
  </>
}
