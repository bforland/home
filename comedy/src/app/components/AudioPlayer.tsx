import { useEffect, useState, type CSSProperties, type RefObject } from 'react'
import { formatClock } from '../lib/timing'
import { Icon } from './Icon'

const SKIP_SECONDS = 10

// A set's recording, played the way Recorder does: a thick slider with the times under it, and
// back 10 / play / forward 10. The play button changes shape between paused and playing. The audio
// element is shared with the transcript's clip buttons (useClipPlayer), so the player follows
// whatever plays. While it plays, the lock screen and notification shade show the set and control it.
export function AudioPlayer({ audioRef, src, title, subtitle }: { audioRef: RefObject<HTMLAudioElement | null>; src: string; title: string; subtitle: string }) {
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [failed, setFailed] = useState(false)
  const known = Number.isFinite(duration) && duration > 0

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const session = 'mediaSession' in navigator ? navigator.mediaSession : null
    const sync = () => {
      setPlaying(!audio.paused)
      setPosition(audio.currentTime)
      setDuration(audio.duration)
      if (session && Number.isFinite(audio.duration) && audio.duration > 0) {
        try { session.setPositionState({ duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate }) } catch { /* unsupported */ }
      }
    }
    const onPlay = () => {
      sync()
      if (!session) return
      session.metadata = new MediaMetadata({ title, artist: subtitle, album: 'Comedy tracker' })
      session.playbackState = 'playing'
    }
    const onPause = () => { sync(); if (session) session.playbackState = 'paused' }
    const onError = () => setFailed(true)
    const onLoad = () => { setFailed(false); sync() }
    const events: [string, () => void][] = [['play', onPlay], ['pause', onPause], ['ended', onPause], ['timeupdate', sync], ['durationchange', sync], ['loadedmetadata', onLoad], ['seeked', sync], ['error', onError]]
    for (const [name, handler] of events) audio.addEventListener(name, handler)
    if (session) {
      const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
        ['play', () => void audio.play()],
        ['pause', () => audio.pause()],
        ['seekbackward', details => skipBy(audio, -(details.seekOffset ?? SKIP_SECONDS))],
        ['seekforward', details => skipBy(audio, details.seekOffset ?? SKIP_SECONDS)],
        ['seekto', details => { if (details.seekTime !== undefined) audio.currentTime = details.seekTime }],
      ]
      for (const [action, handler] of actions) { try { session.setActionHandler(action, handler) } catch { /* unsupported action */ } }
    }
    return () => {
      for (const [name, handler] of events) audio.removeEventListener(name, handler)
      if (!session) return
      for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto'] as MediaSessionAction[]) { try { session.setActionHandler(action, null) } catch { /* unsupported action */ } }
      session.metadata = null
      session.playbackState = 'none'
    }
  }, [audioRef, title, subtitle])

  const audio = () => audioRef.current
  const toggle = () => { const element = audio(); if (!element) return; if (element.paused) void element.play().catch(() => setFailed(true)); else element.pause() }
  const progress = known ? Math.min(100, (position / duration) * 100) : 0
  const label = `${formatClock(position * 1000)} of ${known ? formatClock(duration * 1000) : 'unknown length'}`

  return <div className="audio-player" data-playing={playing || undefined}>
    <audio ref={audioRef} src={src || undefined} preload="metadata" />
    <input type="range" className="audio-seek" aria-label="Position in the recording" aria-valuetext={label}
      min={0} max={known ? duration : 1} step={1} value={known ? position : 0} disabled={!known}
      style={{ '--progress': `${progress}%` } as CSSProperties}
      onChange={event => { const element = audio(); if (element) { element.currentTime = Number(event.target.value); setPosition(element.currentTime) } }} />
    <div className="audio-times" aria-hidden="true"><span>{formatClock(position * 1000)}</span><span>{known ? formatClock(duration * 1000) : '--:--'}</span></div>
    <div className="audio-controls">
      <button type="button" className="icon-button" aria-label={`Back ${SKIP_SECONDS} seconds`} disabled={!known} onClick={() => { const element = audio(); if (element) skipBy(element, -SKIP_SECONDS) }}><Icon name="replay_10" /></button>
      <button type="button" className="audio-play" aria-label={playing ? 'Pause the recording' : 'Play the recording'} disabled={!src} onClick={toggle} data-press-now>
        <Icon name={playing ? 'pause' : 'play_arrow'} filled size={32} /></button>
      <button type="button" className="icon-button" aria-label={`Forward ${SKIP_SECONDS} seconds`} disabled={!known} onClick={() => { const element = audio(); if (element) skipBy(element, SKIP_SECONDS) }}><Icon name="forward_10" /></button>
    </div>
    {failed && <p role="alert">Couldn't play the recording.</p>}
  </div>
}

function skipBy(audio: HTMLAudioElement, seconds: number) {
  const end = Number.isFinite(audio.duration) ? audio.duration : Infinity
  audio.currentTime = Math.min(end, Math.max(0, audio.currentTime + seconds))
}
