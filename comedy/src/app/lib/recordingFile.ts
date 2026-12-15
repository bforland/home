export const ALLOWED_RECORDING_TYPES: readonly string[] = [
  'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/webm',
]

export function recordingExtension(fileName: string): string | null {
  const extension = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase() : ''
  return /^[a-z0-9]+$/.test(extension) ? extension : null
}

export function recordingContentType(fileName: string, browserType: string): string | null {
  if (ALLOWED_RECORDING_TYPES.includes(browserType)) return browserType
  const extension = recordingExtension(fileName)
  const contentTypesByExtension: Record<string, string> = {
    m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac',
    mp3: 'audio/mpeg', wav: 'audio/wav', webm: 'audio/webm',
  }
  return extension && Object.hasOwn(contentTypesByExtension, extension) ? contentTypesByExtension[extension] : null
}
