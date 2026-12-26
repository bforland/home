export const ALLOWED_RECORDING_TYPES: readonly string[] = [
  'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/webm',
]

export function recordingExtension(fileName: string): string | null {
  const extension = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase() : ''
  return /^[a-z0-9]+$/.test(extension) ? extension : null
}

const CONTENT_TYPES_BY_EXTENSION: Record<string, string> = {
  m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac',
  mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm',
}

export function recordingContentType(fileName: string, browserType: string): string | null {
  if (ALLOWED_RECORDING_TYPES.includes(browserType)) return browserType
  const extension = recordingExtension(fileName)
  return extension && Object.hasOwn(CONTENT_TYPES_BY_EXTENSION, extension) ? CONTENT_TYPES_BY_EXTENSION[extension] : null
}

// The type and file extension to store a recording under, or null when it can't be stored. Some
// recorders share files with no extension, or a name like "New Recording 3.5"; those take the
// extension from the type, because transcription goes by the stored extension.
export function recordingStorage(fileName: string, browserType: string): { contentType: string; extension: string } | null {
  const contentType = recordingContentType(fileName, browserType)
  if (!contentType) return null
  const extension = recordingExtension(fileName)
  if (extension && Object.hasOwn(CONTENT_TYPES_BY_EXTENSION, extension)) return { contentType, extension }
  const fromType = Object.keys(CONTENT_TYPES_BY_EXTENSION).find(key => CONTENT_TYPES_BY_EXTENSION[key] === contentType)
  return { contentType, extension: fromType ?? 'm4a' }
}

// What to tell someone whose recording is in a format the tracker can't store.
export function unsupportedAudioMessage(fileName: string) {
  const extension = recordingExtension(fileName)
  const what = extension ? `.${extension} recordings` : 'this kind of recording'
  return `The tracker can't use ${what}. Export it as M4A, MP3 or WAV and import that.`
}
