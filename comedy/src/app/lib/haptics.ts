// A short tick for the few taps that set something: a star, a rating, a goal checked off, Undo.
// Android's own controls give these a light haptic; everything else stays silent.
export function haptic() {
  try { navigator.vibrate?.(10) } catch { /* not allowed here; it's only a nicety */ }
}
