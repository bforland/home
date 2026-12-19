import { useShine } from '../lib/celebrate'

/** The gold "Comedy tracker" name, shining once per launch and after a set is logged. */
export function Marquee() {
  const shine = useShine()
  return <span key={shine} className={`app-title-text${shine ? ' shine' : ''}`}>Comedy tracker</span>
}
