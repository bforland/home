// Matching a share from Recorder to a set that's already logged, so sharing fills in that set
// instead of starting a new one.

export const SHARE_WINDOW_DAYS = 60

export type Piece = 'audio' | 'transcript' | 'link'

export interface SharedPrefill { audio: File | null; audioTooLarge: boolean; audioUnsupported: string | null; transcript: string | null; recorderUrl: string | null; notes: string | null }

export interface CandidateSet {
  id: string
  performed_at: string
  recorder_share_url: string | null
  audio_path: string | null
  transcript: string | null
  venue?: { name: string } | null
  listing?: { title: string } | null
}

export interface SetMatch<T extends CandidateSet = CandidateSet> {
  set: T
  adds: Piece[]
  kept: Piece[]
  sameRecording: boolean
}

// Several shares in a row (the link, then the transcript) arrive as one list, oldest first.
// The newest of each piece wins; notes come from the first share that had any.
export function mergePrefills(list: SharedPrefill[]): SharedPrefill | null {
  if (!list.length) return null
  const latest = <K extends keyof SharedPrefill>(key: K) => [...list].reverse().find(item => item[key])?.[key] ?? null
  const audio = latest('audio') as File | null
  return {
    audio,
    audioTooLarge: !audio && list.some(item => item.audioTooLarge),
    audioUnsupported: audio ? null : latest('audioUnsupported') as string | null,
    transcript: latest('transcript') as string | null,
    recorderUrl: latest('recorderUrl') as string | null,
    notes: list.find(item => item.notes)?.notes ?? null,
  }
}

export function sharePieces(share: Pick<SharedPrefill, 'audio' | 'transcript' | 'recorderUrl'>): Piece[] {
  return [share.audio && 'audio', share.transcript && 'transcript', share.recorderUrl && 'link'].filter(Boolean) as Piece[]
}

const has = (set: CandidateSet, piece: Piece) =>
  Boolean(piece === 'audio' ? set.audio_path : piece === 'transcript' ? set.transcript?.trim() : set.recorder_share_url)

// Sets from the last two months (or later tonight) that this share could belong to, most recent
// first, with the set that has the same Recorder link at the top. A set with a
// different Recorder link is a different recording, so it's never offered.
export function matchSets<T extends CandidateSet>(sets: T[], share: Pick<SharedPrefill, 'audio' | 'transcript' | 'recorderUrl'>, now: Date,
  { windowDays = SHARE_WINDOW_DAYS, futureHours = 12 } = {}) {
  const pieces = sharePieces(share)
  const from = now.getTime() - windowDays * 86400000
  const to = now.getTime() + futureHours * 3600000
  const matches: SetMatch<T>[] = sets
    .filter(set => { const time = new Date(set.performed_at).getTime(); return time >= from && time <= to })
    .filter(set => !(share.recorderUrl && set.recorder_share_url && set.recorder_share_url !== share.recorderUrl))
    .map(set => ({
      set,
      adds: pieces.filter(piece => !has(set, piece)),
      kept: pieces.filter(piece => has(set, piece) && !(piece === 'link' && set.recorder_share_url === share.recorderUrl)),
      sameRecording: Boolean(share.recorderUrl && set.recorder_share_url === share.recorderUrl),
    }))
  const recentFirst = (left: SetMatch<T>, right: SetMatch<T>) =>
    Number(right.sameRecording) - Number(left.sameRecording) || right.set.performed_at.localeCompare(left.set.performed_at)
  return {
    offers: matches.filter(match => match.adds.length).sort(recentFirst),
    alreadyOn: matches.filter(match => match.sameRecording && !match.adds.length),
  }
}

const PIECE_NAMES: Record<Piece, string> = { audio: 'audio', transcript: 'transcript', link: 'Recorder link' }

export function listPieces(pieces: Piece[]) {
  const names = pieces.map(piece => PIECE_NAMES[piece])
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

// "Tonight", "Last night", or a short date, as seen from now.
export function whenLabel(performedAt: string, now: Date) {
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const performed = new Date(performedAt)
  const daysAgo = Math.round((day(now) - day(performed)) / 86400000)
  if (daysAgo === 0) return 'Tonight'
  if (daysAgo === 1) return 'Last night'
  return performed.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function setName(set: CandidateSet) {
  return set.listing?.title || set.venue?.name || 'Set'
}
