import { useRef } from 'react'
import { importHint } from '../lib/importHint'

// Picks a recording made in any recorder app. It then follows the same path as a share: add it to
// a set that's already logged, or log a new one. This is the only way in on iPhone, where a web
// app can't appear in the share sheet.
export function ImportRecording({ onFiles }: { onFiles: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return <div className="import-recording">
    <button type="button" aria-describedby="import-hint" onClick={() => input.current?.click()}>Import a recording</button>
    <input ref={input} type="file" multiple hidden accept="audio/*,.m4a,.mp3,.wav,.aac,.txt,text/plain" aria-label="Recording to import"
      onChange={event => {
        const files = [...event.target.files ?? []]
        event.target.value = '' // So picking the same file again still counts as a change.
        if (files.length) onFiles(files)
      }} />
    <small id="import-hint">{importHint(navigator.userAgent)}</small>
  </div>
}
