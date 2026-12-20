import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { Icon, type IconName } from './Icon'

export interface MenuItem {
  label: string
  onSelect: () => void
  icon?: IconName
  /** Makes the item a choice: it reads as a radio and shows a check when chosen. */
  checked?: boolean
  destructive?: boolean
  disabled?: boolean
}

/** An id for a menu and its trigger's popoverTarget. */
export function useMenuId() {
  return `menu-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
}

// Material 3 menu on the Popover API. Its trigger opens it (popoverTarget={id}); a tap outside,
// Esc or Android's back gesture closes it. It opens under the trigger, or above it near the bottom
// of the screen, lined up with the trigger's start or end. Arrow keys move between items.
export function Menu({ id, label, items, align = 'start' }: { id: string; label: string; items: MenuItem[]; align?: 'start' | 'end' }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const menu = ref.current
    if (!menu) return
    const place = (event: Event) => {
      if ((event as ToggleEvent).newState !== 'open') return
      const trigger = document.querySelector<HTMLElement>(`[popovertarget="${id}"]`)
      if (!trigger) return
      const box = trigger.getBoundingClientRect()
      const below = box.bottom < window.innerHeight * 0.6
      Object.assign(menu.style, {
        top: below ? `${box.bottom + 4}px` : 'auto',
        bottom: below ? 'auto' : `${window.innerHeight - box.top + 4}px`,
        maxHeight: `${(below ? window.innerHeight - box.bottom : box.top) - 16}px`,
        left: align === 'start' ? `${Math.max(8, box.left)}px` : 'auto',
        right: align === 'end' ? `${Math.max(8, window.innerWidth - box.right)}px` : 'auto',
        maxWidth: `${(align === 'start' ? window.innerWidth - box.left : box.right) - 8}px`,
        transformOrigin: `${align === 'start' ? 'left' : 'right'} ${below ? 'top' : 'bottom'}`,
      })
    }
    // Focus lands on the chosen item, or the first.
    const focus = (event: Event) => {
      if ((event as ToggleEvent).newState !== 'open') return
      const options = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')]
      ;(options.find(option => option.getAttribute('aria-checked') === 'true') ?? options[0])?.focus()
    }
    menu.addEventListener('beforetoggle', place)
    menu.addEventListener('toggle', focus)
    return () => {
      menu.removeEventListener('beforetoggle', place)
      menu.removeEventListener('toggle', focus)
    }
  }, [id, align])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const options = [...event.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)')]
    const index = options.indexOf(document.activeElement as HTMLElement)
    const go = (next: number) => { event.preventDefault(); options[(next + options.length) % options.length]?.focus() }
    if (event.key === 'ArrowDown') go(index + 1)
    else if (event.key === 'ArrowUp') go(index - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(options.length - 1)
    else if (event.key === 'Tab') ref.current?.hidePopover()
  }

  return <div ref={ref} id={id} popover="auto" role="menu" aria-label={label} className="m3-menu" onKeyDown={onKeyDown}>
    {items.map(item => <button key={item.label} type="button" role={item.checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={item.checked}
      disabled={item.disabled} tabIndex={-1} className={`m3-menu-item${item.destructive ? ' destructive' : ''}`}
      onClick={() => { ref.current?.hidePopover(); item.onSelect() }}>
      {item.icon && <Icon name={item.icon} />}
      <span className="m3-menu-label">{item.label}</span>
      {item.checked && <Icon name="check" className="m3-menu-check" />}
    </button>)}
  </div>
}
