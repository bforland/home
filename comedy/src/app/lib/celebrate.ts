// The marquee title shines once when the app opens and again whenever a new set is logged.
export const CELEBRATE_EVENT = 'comedy:celebrate'

export function celebrate() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CELEBRATE_EVENT))
}
