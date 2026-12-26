import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Link, useLocation, useNavigate, type To } from 'react-router-dom'
import { goBack } from '../lib/navigation'
import { Icon } from './Icon'
import { TransitionLink } from './TransitionLink'

/** What the shell knows that every screen's bar shows: a recording shared to the app, or made in it, waiting to be logged. */
export const ShellContext = createContext({ hasShare: false, hasRecording: false })

type TopAppBarProps = {
  /** The bar's title. In a large bar, the small title that appears once the headline scrolls under. */
  title: ReactNode
  /** Makes it a large bar: this headline sits below the bar and collapses into it on scroll. */
  headline?: ReactNode
  /** Shows the back arrow, which goes back through the app's history or up to this route. */
  back?: To
  /** A full-screen dialog's bar: a close (X) in place of the back arrow. */
  close?: boolean
  /** Replaces what the back arrow or close does, for a screen that asks before leaving. */
  onBack?: () => void
  /** Up to two icon buttons, before the avatar. */
  actions?: ReactNode
  /** The profile avatar, on the top-level screens. */
  avatar?: boolean
  /** Sets the title in the marquee's gold serif. */
  brand?: boolean
}

// Android's top app bar: back arrow, a left-aligned title, actions on the right. It's transparent
// over the page until content scrolls under it, then takes the surface-container tint, and the
// status bar (theme-color) follows.
export function TopAppBar({ title, headline, back, close = false, onBack, actions, avatar = false, brand = false }: TopAppBarProps) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { hasShare, hasRecording } = useContext(ShellContext)
  const bar = useRef<HTMLElement>(null)
  const headlineRef = useRef<HTMLHeadingElement>(null)
  useScrollState(bar, headlineRef)
  const large = headline !== undefined
  const titleClass = `top-app-bar-title${brand ? ' app-title' : ''}`
  return <>
    <header ref={bar} className={`top-app-bar${large ? ' large' : ''}${back === undefined ? '' : ' with-back'}`}>
      {back !== undefined && <button type="button" className="icon-button" aria-label={close ? 'Close' : 'Back'} onClick={() => onBack ? onBack() : goBack(navigate, back)}>
        <Icon name={close ? 'close' : 'arrow_back'} /></button>}
      {large ? <p className={titleClass} aria-hidden="true">{title}</p> : <h1 className={titleClass}>{title}</h1>}
      {(actions || avatar) && <div className="top-app-bar-actions">
        {actions}
        {avatar && <TransitionLink kind="nav-forward" to="/profile" className="icon-button avatar-button" aria-label="Profile">
          <span className="avatar"><Icon name="person" filled size={20} /></span>
        </TransitionLink>}
      </div>}
    </header>
    {large && <h1 ref={headlineRef} className={`top-app-bar-headline${brand ? ' app-title' : ''}`}>{headline}</h1>}
    {hasShare && pathname !== '/log' && <p className="panel share-banner" role="status">A recording is waiting. <Link to="/log">Log it now</Link></p>}
    {hasRecording && !hasShare && pathname !== '/log' && <p className="panel share-banner" role="status">You have a recording that isn't on a set yet. <Link to="/record">Open it</Link></p>}
  </>
}

function useScrollState(bar: RefObject<HTMLElement | null>, headline: RefObject<HTMLHeadingElement | null>) {
  useEffect(() => {
    const header = bar.current
    if (!header) return
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
    let frame = 0
    let tinted: boolean | null = null
    const update = (force = false) => {
      frame = 0
      const scrolled = window.scrollY > 0
      const under = headline.current
      header.toggleAttribute('data-scrolled', scrolled)
      header.toggleAttribute('data-collapsed', under ? under.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom + 1 : scrolled)
      if (scrolled === tinted && !force) return
      tinted = scrolled
      const colour = getComputedStyle(document.documentElement).getPropertyValue(scrolled ? '--md-sys-color-surface-container' : '--md-sys-color-surface').trim()
      // Both metas get the colour of the theme that's showing, so the in-app theme choice counts too.
      if (colour) metas.forEach(meta => { meta.content = colour })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => update()) }
    const recolour = () => requestAnimationFrame(() => update(true))
    update(true)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    const scheme = matchMedia('(prefers-color-scheme: dark)')
    scheme.addEventListener('change', recolour)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      scheme.removeEventListener('change', recolour)
      cancelAnimationFrame(frame)
    }
  }, [bar, headline])
}
