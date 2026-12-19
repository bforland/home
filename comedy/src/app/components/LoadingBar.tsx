// What a screen shows while it has nothing to show yet: an indeterminate linear progress bar, the
// Material way, instead of a "Loading…" line. It fades in after a beat, so quick loads don't flash it.
export function LoadingBar({ label = 'Loading' }: { label?: string }) {
  return <div className="loading-bar" role="status"><span className="visually-hidden">{label}…</span></div>
}
