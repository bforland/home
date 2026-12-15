export function normalizeRecorderShareUrl(input: string): string | null {
  try {
    const url = new URL(input.trim())
    return url.protocol === 'https:' && url.hostname === 'recorder.google.com' ? url.href : null
  } catch {
    return null
  }
}

export function isLikelyRecorderInput(input: string): boolean {
  return input.trim().length > 0
}
