// How to get a recording out of the phone's own recorder and into the tracker.
export function importHint(userAgent: string) {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'In Voice Memos: open the recording, tap Share, then Save to Files. Then pick it here.'
  if (/Android/.test(userAgent)) return 'Or share it to Comedy tracker straight from your recorder app.'
  return 'Pick an M4A, MP3 or WAV file, and its transcript (.txt) if you have one.'
}
