import { normalizeRecorderShareUrl } from './recorderLink'

export const MAX_AUDIO_BYTES = 52428800
const AUDIO_EXTENSIONS = ['m4a', 'mp3', 'wav', 'aac', 'ogg', 'oga', 'opus', 'flac', '3gp', 'amr']
const LONG_TEXT_CHARACTERS = 200

export interface FileLike { name: string; type: string; size: number }
export interface SharedItems { title?: string; text?: string; url?: string; files: FileLike[] }

const extensionOf = (name: string) => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''

export function classifySharedFile(file: FileLike): 'audio' | 'transcript' | 'other' {
  const type = file.type.toLowerCase()
  const extension = extensionOf(file.name)
  if (type.startsWith('audio/') || AUDIO_EXTENSIONS.includes(extension)) return 'audio'
  if (type === 'text/plain' || extension === 'txt') return 'transcript'
  return 'other'
}

// Finds a recorder.google.com link in free text, trimming trailing punctuation from prose.
export function extractRecorderUrl(...texts: (string | undefined)[]): string | null {
  for (const text of texts) {
    for (const match of text?.match(/https:\/\/recorder\.google\.com\/[^\s<>"']+/gi) ?? []) {
      const normalized = normalizeRecorderShareUrl(match.replace(/[.,;:!?)\]]+$/, ''))
      if (normalized) return normalized
    }
  }
  return null
}

function largest<T extends FileLike>(files: T[]): T | null {
  return files.reduce<T | null>((best, file) => (!best || file.size > best.size ? file : best), null)
}

export interface SharedClassification<T extends FileLike> {
  audio: T | null
  audioTooLarge: boolean
  transcriptFile: T | null
  transcriptText: string | null
  recorderUrl: string | null
  notes: string | null
}

// Several files can arrive: use the largest audio that fits the upload limit (the full recording),
// and the largest .txt as the transcript. A .txt file beats long shared text.
export function classifyShare<T extends FileLike>({ title = '', text = '', url = '', files }: Omit<SharedItems, 'files'> & { files: T[] }): SharedClassification<T> {
  const audioFiles = files.filter(file => classifySharedFile(file) === 'audio')
  const fitting = audioFiles.filter(file => file.size <= MAX_AUDIO_BYTES)
  const recorderUrl = extractRecorderUrl(url, text, title)
  const prose = text.replace(/https?:\/\/\S+/g, '').trim()
  const trimmedTitle = title.trim()
  return {
    audio: largest(fitting),
    audioTooLarge: audioFiles.length > 0 && fitting.length === 0,
    transcriptFile: largest(files.filter(file => classifySharedFile(file) === 'transcript')),
    transcriptText: prose.length >= LONG_TEXT_CHARACTERS ? text.trim() : null,
    recorderUrl,
    // Only a plain, short title is trusted as notes; anything else is left for the user.
    notes: trimmedTitle && trimmedTitle.length <= 120 && !/https?:\/\//.test(trimmedTitle) ? trimmedTitle : null,
  }
}

export function sharedSummary(parts: { audio: boolean; transcript: boolean; link: boolean }) {
  const items = [parts.audio && 'audio ✓', parts.transcript && 'transcript ✓', parts.link && 'link ✓'].filter(Boolean)
  return items.length ? `From Recorder: ${items.join(' · ')}` : ''
}
