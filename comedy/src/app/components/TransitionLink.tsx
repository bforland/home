import { Link, useNavigate, type LinkProps } from 'react-router-dom'
import { navigateAs, type NavKind } from '../lib/navigation'

/** A Link whose navigation animates as `kind`; without a kind it's a plain Link. */
export function TransitionLink({ kind, onClick, ...props }: LinkProps & { kind?: NavKind }) {
  const navigate = useNavigate()
  return <Link {...props} onClick={event => {
    onClick?.(event)
    if (!kind || event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey || props.target === '_blank') return
    event.preventDefault()
    navigateAs(navigate, props.to, kind, { replace: props.replace, state: props.state, relative: props.relative, preventScrollReset: props.preventScrollReset })
  }} />
}
