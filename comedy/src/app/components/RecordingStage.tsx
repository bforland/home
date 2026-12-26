import { useEffect, useRef, useState, type RefObject } from 'react'
import { formatElapsed } from '../lib/recordings'

const HOLD_MS = 1000

// Like a mixing desk: green from the middle, through yellow, to red where sound is close to
// distorting. Positions are fractions of a full-height bar, which is the square root of the level.
const LEVEL_COLORS: [number, string][] = [[0, '#34d058'], [0.45, '#34d058'], [0.68, '#ffd60a'], [0.88, '#ff453a'], [1, '#ff453a']]

/** Draws the last few seconds of sound as bars, newest on the right, to read from a distance. */
export function drawLevels(canvas: HTMLCanvasElement, history: number[]) {
  const pen = canvas.getContext('2d')
  if (!pen) return
  const { clientWidth: width, clientHeight: height } = canvas
  const scale = window.devicePixelRatio
  const [pixelWidth, pixelHeight] = [Math.round(width * scale), Math.round(height * scale)]
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) { canvas.width = pixelWidth; canvas.height = pixelHeight }
  const step = 14
  const count = Math.floor(width / step)
  history.splice(0, history.length - count)
  pen.setTransform(scale, 0, 0, scale, 0, 0)
  pen.clearRect(0, 0, width, height)
  const colors = pen.createLinearGradient(0, 0, 0, height)
  for (const [at, color] of LEVEL_COLORS) {
    colors.addColorStop((1 - at) / 2, color)
    colors.addColorStop((1 + at) / 2, color)
  }
  pen.fillStyle = colors
  for (let bar = 0; bar < count; bar += 1) {
    const level = Math.sqrt(history[history.length - count + bar] ?? 0) // So quiet talking still shows.
    const barHeight = Math.max(6, Math.min(1, level) * height)
    pen.beginPath()
    pen.roundRect(bar * step + 2, (height - barHeight) / 2, step - 4, barHeight, 5)
    pen.fill()
  }
}

// The screen while recording: a large clock, large levels and a stop button that has to be held,
// so a tap or a bump doesn't end the set. It's always black with a bright clock, to read across a stage.
export function RecordingStage({ elapsedMs, warnings, stopping, canvasRef, onStop }: {
  elapsedMs: number
  warnings: string[]
  stopping: boolean
  canvasRef: RefObject<HTMLCanvasElement | null>
  onStop: () => void
}) {
  const [holding, setHolding] = useState(false)
  const [hint, setHint] = useState('')
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  // Android's back gesture shouldn't end a set either: a spare history entry for this same screen
  // soaks it up.
  useEffect(() => {
    const url = window.location.href
    const spare = () => window.history.pushState(window.history.state, '', url)
    const onPop = () => { spare(); setHint('Still recording. Hold the button to stop.') }
    spare()
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (window.location.href === url) window.history.back()
    }
  }, [])

  function release(tapped: boolean) {
    window.clearTimeout(timer.current)
    setHolding(false)
    if (tapped && !stopping) setHint('Still recording. Hold the button to stop.')
  }
  const clock = formatElapsed(elapsedMs)
  return <div className="recording-stage" onContextMenu={event => event.preventDefault()}>
    <p className="recording-state">{stopping ? 'Saving…' : 'Recording'}</p>
    <div className={`recording-clock${clock.length > 5 ? ' long' : ''}`} role="timer">{clock}</div>
    <canvas ref={canvasRef} className="recording-levels" aria-hidden="true" />
    <div className="recording-notes" role="status">
      {warnings.length > 0 ? warnings.slice(0, 2).map(warning => <p key={warning} className="recording-warning">{warning}</p>) : <p>{hint}</p>}
    </div>
    <button type="button" className={`recording-stop${holding ? ' holding' : ''}`} disabled={stopping}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
        setHolding(true)
        timer.current = window.setTimeout(onStop, HOLD_MS)
      }}
      onPointerUp={() => release(true)} onPointerCancel={() => release(false)}
      onClick={event => { if (event.detail === 0) onStop() /* a keyboard or screen reader press */ }}>
      <span>Hold to stop recording</span></button>
  </div>
}
