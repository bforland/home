// What the tracker knows about a recording made with its own recorder. Times inside a recording
// are milliseconds from its start.
export const PIECE_MS = 2000
/** 96 kbps: about 0.7 MB a minute, so the 50 MB upload limit is about 70 minutes. */
export const RECORDING_BITS_PER_SECOND = 96000
const LONG_RECORDING_MS = 65 * 60000

/** A stretch when the phone was locked, the app was hidden or the microphone was taken away. */
export interface Gap { fromMs: number; toMs: number | null }

export interface Recording {
  id: string
  startedAt: number
  /** Null until it's stopped properly: still recording, or the app closed in the middle. */
  stoppedAt: number | null
  type: string
  gaps: Gap[]
  /** Where the audio file was saved on the phone, if it was. */
  savedTo: string | null
}

export const openGap = (gaps: Gap[], atMs: number): Gap[] =>
  gaps.at(-1)?.toMs === null ? gaps : [...gaps, { fromMs: atMs, toMs: null }]

export const closeGap = (gaps: Gap[], atMs: number): Gap[] =>
  gaps.map(gap => gap.toMs === null ? { ...gap, toMs: atMs } : gap)

/** How long it is. One that was cut off is as long as the pieces that were saved. */
export const recordingLength = (recording: Pick<Recording, 'startedAt' | 'stoppedAt'>, pieces: number) =>
  recording.stoppedAt === null ? pieces * PIECE_MS : recording.stoppedAt - recording.startedAt

export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const pad = (value: number) => String(value).padStart(2, '0')
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}` : `${minutes}:${pad(seconds % 60)}`
}

/** For "Minutes on stage", which goes in half minutes. */
export const stageMinutesFor = (ms: number) => String(Math.max(0.5, Math.round(ms / 30000) / 2))

export function describeGaps(gaps: Gap[], lengthMs: number): string | null {
  if (!gaps.length) return null
  const stretches = gaps.map(gap => `${formatElapsed(gap.fromMs)} to ${formatElapsed(gap.toMs ?? lengthMs)}`)
  return `Probably silent from ${stretches.join(', and ')}, while your phone was locked or in another app.`
}

export function recordingFileName(recording: Pick<Recording, 'startedAt' | 'type'>) {
  const date = new Date(recording.startedAt)
  const pad = (value: number) => String(value).padStart(2, '0')
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  return `comedy-set-${day}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}.${recording.type === 'audio/webm' ? 'webm' : 'm4a'}`
}

export interface RecorderState { elapsedMs: number; lastGapMs: number | null; silent: boolean; mayLock: boolean; storageFailing: boolean }

/** What to tell the person while it records, most urgent first. */
export function recordingWarnings({ elapsedMs, lastGapMs, silent, mayLock, storageFailing }: RecorderState): string[] {
  return [
    storageFailing && "Your phone couldn't save the last part. Stop soon and free up some space.",
    silent && 'No sound is reaching the microphone. Another app or a call may be using it.',
    lastGapMs !== null && `Your phone was locked or in another app for ${formatElapsed(lastGapMs)}, so that part is probably silent. It's recording again now.`,
    mayLock && "Your phone may lock itself, which would stop the sound. Turn off battery saver if it's on.",
    elapsedMs > LONG_RECORDING_MS && 'Past about 70 minutes, a recording is too big to add to a set. You can still save it to your phone.',
  ].filter(warning => warning !== false)
}
