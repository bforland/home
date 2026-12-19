import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { continueList, isBulletLineAt, shiftBullets, toggleBullets, type Edit } from '../lib/richText'
import { Icon } from './Icon'

// A textarea for version text with simple bullets: a toolbar button turns lines into bullets,
// Enter continues a list, and Tab / Shift+Tab (or the arrow buttons, on a phone) nest them.
export function BulletTextarea({ id, value, onChange, rows = 10, autoFocus = false }: {
  id: string; value: string; onChange: (value: string) => void; rows?: number; autoFocus?: boolean
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const pendingSelection = useRef<[number, number] | null>(null)
  useLayoutEffect(() => {
    if (!pendingSelection.current || !area.current) return
    area.current.setSelectionRange(...pendingSelection.current)
    pendingSelection.current = null
  }, [value])

  function apply(edit: Edit) {
    pendingSelection.current = [edit.start, edit.end]
    onChange(edit.text)
    area.current?.focus()
  }
  const selection = () => [area.current?.selectionStart ?? value.length, area.current?.selectionEnd ?? value.length] as const

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const [start, end] = selection()
    if (event.key === 'Enter' && !event.shiftKey && start === end) {
      const edit = continueList(value, start)
      if (edit) { event.preventDefault(); apply(edit) }
    } else if (event.key === 'Tab' && isBulletLineAt(value, start)) {
      event.preventDefault()
      apply(shiftBullets(value, start, end, event.shiftKey ? -1 : 1))
    }
  }

  // Keep focus in the textarea when a toolbar button is pressed, so the selection survives.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault()
  return <div className="bullet-textarea">
    <div className="format-bar" role="toolbar" aria-label="Formatting" aria-controls={id}>
      <button type="button" onMouseDown={keepFocus} onClick={() => apply(toggleBullets(value, ...selection()))} title="Bullets">• List</button>
      <button type="button" onMouseDown={keepFocus} onClick={() => apply(shiftBullets(value, ...selection(), -1))} aria-label="Outdent bullet" title="Outdent"><Icon name="format_indent_decrease" size={20} /></button>
      <button type="button" onMouseDown={keepFocus} onClick={() => apply(shiftBullets(value, ...selection(), 1))} aria-label="Indent bullet" title="Indent"><Icon name="format_indent_increase" size={20} /></button>
    </div>
    <textarea id={id} ref={area} value={value} rows={rows} autoFocus={autoFocus} onKeyDown={keyDown} onChange={event => onChange(event.target.value)} />
  </div>
}
