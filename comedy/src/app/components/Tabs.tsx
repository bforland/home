import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

export interface Tab<Id extends string> { id: Id; label: string; badge?: ReactNode }

// Material 3 primary tabs: equal-width tabs under the app bar with an indicator under the current
// one's label that slides over when the tab changes. Arrow keys move between tabs.
export function Tabs<Id extends string>({ tabs, value, onChange, label, panelId }: {
  tabs: Tab<Id>[]
  value: Id
  onChange: (id: Id) => void
  label: string
  panelId: string
}) {
  const list = useRef<HTMLDivElement>(null)
  const indicator = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const place = () => {
      const current = list.current?.querySelector<HTMLElement>('[aria-selected="true"] .tab-label')
      const bar = indicator.current
      if (!current || !bar || !list.current) return
      const box = current.getBoundingClientRect()
      const origin = list.current.getBoundingClientRect()
      bar.style.width = `${box.width}px`
      bar.style.transform = `translateX(${box.left - origin.left + list.current.scrollLeft}px)`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [value, tabs])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(tab => tab.id === value)
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    onChange(next.id)
    list.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus()
  }

  return <div ref={list} role="tablist" aria-label={label} className="m3-tabs" onKeyDown={onKeyDown}>
    {tabs.map(tab => <button key={tab.id} type="button" role="tab" data-tab={tab.id} aria-selected={tab.id === value} aria-controls={panelId}
      tabIndex={tab.id === value ? 0 : -1} onClick={() => onChange(tab.id)}>
      <span className="tab-label">{tab.label}{tab.badge}</span>
    </button>)}
    <span ref={indicator} className="m3-tabs-indicator" aria-hidden="true" />
  </div>
}
