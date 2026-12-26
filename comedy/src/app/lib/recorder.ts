import { closeGap, openGap, PIECE_MS, RECORDING_BITS_PER_SECOND, type Recording, type RecorderState } from './recordings'
import { putPiece, putRecording, type Piece } from './recordingStore'

// MP4 first: the player and transcription both know its length, which they don't for WebM.
const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4;codecs=opus', 'audio/mp4', 'audio/webm;codecs=opus']
const LEVEL_MS = 100
const SILENT_PEAK = 0.0001 // -80 dB. A quiet room is well above this; a silenced microphone is exactly 0.
const SILENT_AFTER_MS = 5000

export interface RecorderHandlers {
  /** About ten times a second: the loudest sample since the last call, from 0 to 1. */
  onTick: (level: number, state: RecorderState) => void
  /** It has stopped, by request or because the phone took the microphone away, and is stored. */
  onStopped: (id: string, error?: string) => void
}
export interface ActiveRecording { id: string; stop: () => void }

export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && 'indexedDB' in globalThis

export function microphoneError(error: unknown) {
  const name = error instanceof Error ? error.name : ''
  if (name === 'NotAllowedError') return "The tracker isn't allowed to use the microphone. Allow it in your browser's settings for this site, then try again."
  if (name === 'NotFoundError') return 'No microphone was found.'
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it and try again.'
  return `Couldn't start recording: ${error instanceof Error ? error.message : String(error)}`
}

export async function startRecording({ onTick, onStopped }: RecorderHandlers): Promise<ActiveRecording> {
  // Call-style processing would flatten the room and treat laughs as noise.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
  const track = stream.getAudioTracks()[0]
  let context: AudioContext | null = null
  try {
    const mimeType = FORMATS.find(format => MediaRecorder.isTypeSupported(format))
    if (!mimeType) throw new Error('this browser has no audio format the tracker can use')
    void navigator.storage?.persist?.().catch(() => false)

    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: RECORDING_BITS_PER_SECOND })
    let recording: Recording = { id: crypto.randomUUID(), startedAt: Date.now(), stoppedAt: null, type: mimeType.split(';')[0], gaps: [], savedTo: null }
    await putRecording(recording)
    const { id } = recording

    let ending = false
    let wakeLock: WakeLockSentinel | null = null
    let mayLock = false
    let lastGapMs: number | null = null
    let silentSince: number | null = null
    let storageFailing = false
    let index = 0
    let unsaved: Piece[] = []
    let writing = Promise.resolve()
    let error: string | undefined
    const elapsed = () => Date.now() - recording.startedAt

    // Pieces that can't be written wait in memory and are tried again with the next one.
    const flush = async () => {
      try {
        while (unsaved.length) { await putPiece(unsaved[0]); unsaved = unsaved.slice(1) }
        storageFailing = false
      } catch (writeError) { storageFailing = true; console.warn('Could not store part of the recording', writeError) }
    }
    const save = () => { writing = writing.then(() => putRecording(recording)).then(() => undefined, (writeError: unknown) => console.warn('Could not store recording details', writeError)) }

    const keepScreenOn = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (ending) void lock.release(); else wakeLock = lock
        mayLock = false
      } catch { mayLock = !document.hidden }
    }
    const checkGap = () => {
      if (ending) return
      if (document.hidden || track.muted) {
        recording = { ...recording, gaps: openGap(recording.gaps, elapsed()) }
      } else {
        const open = recording.gaps.at(-1)
        if (open?.toMs !== null) return
        recording = { ...recording, gaps: closeGap(recording.gaps, elapsed()) }
        lastGapMs = elapsed() - open.fromMs
        try { navigator.vibrate?.([200, 100, 200]) } catch { /* only a nudge */ }
      }
      save()
    }
    const onVisibility = () => {
      checkGap()
      if (document.hidden) return
      void keepScreenOn()
      void context?.resume()
    }

    context = new AudioContext()
    void context.resume()
    const analyser = context.createAnalyser()
    analyser.fftSize = 8192 // Longer than LEVEL_MS, so no sound falls between readings.
    context.createMediaStreamSource(stream).connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    const tick = () => {
      analyser.getFloatTimeDomainData(samples)
      const level = samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)
      if (level > SILENT_PEAK || document.hidden || context?.state !== 'running') silentSince = null
      else silentSince ??= Date.now()
      onTick(level, { elapsedMs: elapsed(), lastGapMs, silent: silentSince !== null && Date.now() - silentSince >= SILENT_AFTER_MS, mayLock, storageFailing })
    }
    const timer = setInterval(tick, LEVEL_MS)

    const end = () => {
      if (ending) return
      recording = { ...recording, stoppedAt: Date.now(), gaps: closeGap(recording.gaps, elapsed()) }
      ending = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      if (recorder.state !== 'inactive') recorder.stop()
    }
    recorder.ondataavailable = event => {
      if (!event.data.size) return
      unsaved = [...unsaved, { id, index: index++, blob: event.data }]
      writing = writing.then(flush)
    }
    recorder.onerror = () => { error = 'The recording stopped by itself. Everything up to then is saved.'; end() }
    recorder.onstop = () => {
      if (!ending) error = 'Your phone stopped the recording. Everything up to then is saved.'
      end()
      stream.getTracks().forEach(each => each.stop())
      void context?.close()
      void wakeLock?.release()
      save()
      void writing.then(flush).then(() => {
        if (unsaved.length) error = "Your phone ran out of space, so the end of the recording couldn't be saved."
        onStopped(id, error)
      })
    }
    track.addEventListener('mute', checkGap)
    track.addEventListener('unmute', checkGap)
    document.addEventListener('visibilitychange', onVisibility)
    recorder.start(PIECE_MS)
    recording = { ...recording, startedAt: Date.now() }
    save()
    void keepScreenOn()
    return { id, stop: end }
  } catch (startError) {
    stream.getTracks().forEach(each => each.stop())
    void context?.close()
    throw startError
  }
}
