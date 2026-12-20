import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  defaultComparison, versionDate, versionKind, versionTitle, type BitVersionRow,
} from '../lib/bitVersions'
import { confirmVersion, deleteVersion, moveVersion, saveVersionEdits, setStarredVersion } from '../lib/bitVersionsApi'
import { BitPicker } from './BitPicker'
import { ConfirmDialog } from './ConfirmDialog'
import { haptic } from '../lib/haptics'
import { showSnackbar } from '../lib/snackbar'
import type { PickerBit } from '../lib/bitPicker'
import { getRecordingUrl } from '../lib/setsApi'
import { formatClock, spansTime } from '../lib/timing'
import { useClipPlayer } from '../lib/useClipPlayer'

// Signed recording links, kept for the session (they last an hour; a page rarely stays that long).
const recordingUrls = new Map<string, string>()
import { diffWords, wordCount } from '../lib/diff'
import { BulletTextarea } from './BulletTextarea'
import { FormattedText } from './FormattedText'
import { Icon } from './Icon'

type Mode = 'text' | 'changes'

function sourceText(version: BitVersionRow) {
  if (version.source === 'claude') return 'split by Claude'
  return version.set ? 'edited by you' : 'written by you'
}

function Diff({ before, after }: { before: string; after: string }) {
  const chunks = useMemo(() => diffWords(before, after), [before, after])
  // Spaces, line breaks and indentation stay outside the marks, so only words are underlined or struck.
  return <p className="version-text">{chunks.map((chunk, index) => chunk.kind === 'same'
    ? <span key={index}>{chunk.text}</span>
    : <span key={index}>{chunk.text.split(/(\s+)/).map((part, partIndex) => !part || /^\s+$/.test(part)
      ? part
      : chunk.kind === 'add' ? <ins key={partIndex} className="diff-add">{part}</ins> : <del key={partIndex} className="diff-del">{part}</del>)}</span>)}</p>
}

function EditVersion({ version, onDone, onCancel }: { version: BitVersionRow; onDone: () => Promise<void>; onCancel: () => void }) {
  const [body, setBody] = useState(version.body)
  const [label, setLabel] = useState(version.label ?? '')
  const [writtenOn, setWrittenOn] = useState(version.written_on)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!body.trim()) { setError('A version needs some text.'); return }
    setSaving(true)
    try {
      await saveVersionEdits(version.id, version.set ? { body: body.trim() } : { body: body.trim(), label: label.trim() || null, written_on: writtenOn })
      await onDone()
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : String(saveError)) } finally { setSaving(false) }
  }
  return <form className="version-edit" onSubmit={save} noValidate>
    {!version.set && <div className="version-edit-row">
      <label>Label<input value={label} maxLength={120} placeholder="e.g. Tighter opener" onChange={event => setLabel(event.target.value)} /></label>
      <label>Date<input type="date" value={writtenOn} onChange={event => setWrittenOn(event.target.value)} /></label>
    </div>}
    <label htmlFor={`version-text-${version.id}`}>Text</label>
    <BulletTextarea id={`version-text-${version.id}`} value={body} rows={14} onChange={setBody} />
    {version.source === 'claude' && <p className="version-note">Once you save, the automatic split won't change this version again.</p>}
    <div className="actions"><button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button><button type="button" onClick={onCancel}>Cancel</button></div>
    {error && <p role="alert">{error}</p>}
  </form>
}

// The right-hand pane: one version's text, its changes against another version, and its actions.
// Move a version to the bit it really is. With a set, the set's outline follows.
function MoveVersion({ version, otherBits, onMoved }: { version: BitVersionRow; otherBits: PickerBit[]; onMoved: (bitId: string, versionId: string) => Promise<void> }) {
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [moving, setMoving] = useState(false)
  async function move(event: FormEvent) {
    event.preventDefault()
    if (!target) return
    setMoving(true)
    try { const id = await moveVersion(version.id, target); await onMoved(target, id) }
    catch (moveError) { setError(moveError instanceof Error ? moveError.message : String(moveError)) } finally { setMoving(false) }
  }
  return <form className="move-version" onSubmit={move} noValidate>
    <span className="move-version-label">Wrong bit? Move to</span>
    <BitPicker label="Move this version to" bits={otherBits} value={target || null} onPick={bitId => setTarget(bitId ?? '')} />
    <button type="submit" disabled={!target || moving}>{moving ? 'Moving…' : 'Move'}</button>
    {version.set && <p className="version-note">It comes off this set's outline here and goes on under the new bit. If that bit already has a version from this set, the two are joined.</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}

export function BitVersionPane({ bitId, version, versions, starredId, otherBits, onChanged }: {
  bitId: string
  otherBits: PickerBit[]
  version: BitVersionRow
  versions: BitVersionRow[]
  starredId: string | null
  onChanged: () => Promise<void>
}) {
  const navigate = useNavigate()
  const others = versions.filter(candidate => candidate.id !== version.id)
  const fallback = defaultComparison(versions, version, starredId)
  const [mode, setMode] = useState<Mode>('text')
  const [compareId, setCompareId] = useState(fallback?.id ?? '')
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState('')
  const clips = useClipPlayer()
  useEffect(() => {
    setMoving(false)
    setCompareId(defaultComparison(versions, version, starredId)?.id ?? '')
    setEditing(false)
    setConfirmDelete(false)
    setError('')
    // Reset only when moving to a different version, not when the list reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version.id])
  const compareWith = others.find(candidate => candidate.id === compareId) ?? fallback
  const starred = starredId === version.id

  async function run(action: () => Promise<unknown>) {
    try { setError(''); await action(); await onChanged() } catch (actionError) { setError(actionError instanceof Error ? actionError.message : String(actionError)) }
  }

  const clip = version.set?.audio_path ? spansTime(version.set.transcript_words, version.spans) : null
  async function playClip() {
    if (!clip || !version.set?.audio_path) return
    try {
      setError('')
      const url = recordingUrls.get(version.set.audio_path) ?? await getRecordingUrl(version.set.audio_path)
      recordingUrls.set(version.set.audio_path, url)
      await clips.play(version.id, url, clip.startMs, clip.endMs)
    } catch (playError) { setError(playError instanceof Error ? playError.message : String(playError)) }
  }

  return <section className="pane version-pane" aria-label="Version">
    <div className="pane-head">
      <h2>{starred && <Icon name="star" filled size="0.9em" className="star" label="Starred" />}{versionTitle(version)}</h2>
      <p className="meta">{versionKind(version)} · {wordCount(version.body)} word{wordCount(version.body) === 1 ? '' : 's'}{clip ? ` · ${formatClock(clip.durationMs)}` : ''} · {sourceText(version)}</p>
      {clip && <div className="version-play">
        <button type="button" className="play-clip" aria-pressed={clips.playingKey === version.id} onClick={() => void playClip()}>
          {clips.playingKey === version.id ? <><Icon name="pause" filled size={20} />Pause</> : <><Icon name="play_arrow" filled size={20} />Play this telling · {formatClock(clip.durationMs)}</>}</button>
        <audio ref={clips.audioRef} preload="none" />
      </div>}
      <div className="version-links">
        <button type="button" className="link-button" aria-pressed={starred} onClick={() => { haptic(); void run(() => setStarredVersion(bitId, starred ? null : version.id)) }}>
          <Icon name="star" filled={starred} size={20} />{starred ? 'Starred' : 'Star'}</button>
        {version.set && <Link to={`/sets/${version.set.id}${version.spans ? `?bit=${bitId}` : ''}`}>{version.spans ? 'Show in recording' : 'Open set'}</Link>}
        {version.set?.recorder_share_url && <a href={version.set.recorder_share_url} target="_blank" rel="noopener noreferrer">Open in Recorder</a>}
        {!editing && <button type="button" className="link-button" onClick={() => setEditing(true)}>Edit</button>}
        <button type="button" className="link-button" aria-expanded={moving} onClick={() => setMoving(!moving)}>Move</button>
        <button type="button" className="link-button destructive" onClick={() => setConfirmDelete(true)}>Delete</button>
      </div>
      <ConfirmDialog open={confirmDelete} title="Delete this version?" confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)}
        onConfirm={() => { setConfirmDelete(false); void run(async () => { await deleteVersion(version.id); showSnackbar('Version deleted'); navigate(`/bits/${bitId}`, { replace: true }) }) }}>
        <p>{version.set && version.source === 'claude'
          ? 'The automatic split may bring it back the next time this set\'s outline changes.'
          : 'It will be gone for good.'}</p>
      </ConfirmDialog>
      {moving && <MoveVersion version={version} otherBits={otherBits} onMoved={async (newBitId, newVersionId) => {
        await onChanged()
        const destination = otherBits.find(bit => bit.id === newBitId)?.title
        showSnackbar(destination ? `Moved to “${destination}”` : 'Version moved')
        navigate(`/bits/${newBitId}/${newVersionId}`, { replace: true })
      }} />}
      {version.needs_review && <div className="version-check" role="note">
        <p><strong>Check this one.</strong> Claude wasn't sure it's the right bit, or where it starts and ends.</p>
        <button type="button" onClick={() => void run(() => confirmVersion(version.id))}>Looks right</button>
        <button type="button" onClick={() => setMoving(true)}>Wrong bit</button>
        {version.set && version.spans && <Link to={`/sets/${version.set.id}?bit=${bitId}`}>Fix in the recording</Link>}
      </div>}
      {!editing && others.length > 0 && <div className="version-compare">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Text</button>
          <button type="button" aria-pressed={mode === 'changes'} onClick={() => setMode('changes')}>Changes</button>
        </div>
        {mode === 'changes' && <label className="compare-select">compared with
          <select value={compareWith?.id ?? ''} onChange={event => setCompareId(event.target.value)}>
            {others.map(candidate => <option key={candidate.id} value={candidate.id}>
              {candidate.id === starredId ? '★ ' : ''}{versionDate(candidate)} · {versionTitle(candidate).split(' · ').slice(1).join(' · ')}</option>)}
          </select></label>}
        {mode === 'changes' && <p className="diff-legend"><ins className="diff-add">added</ins> <del className="diff-del">removed</del></p>}
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="pane-body version-body">
      {editing
        ? <EditVersion version={version} onCancel={() => setEditing(false)} onDone={async () => { setEditing(false); await onChanged() }} />
        : mode === 'changes' && compareWith
          ? <Diff before={compareWith.body} after={version.body} />
          : <FormattedText text={version.body} />}
    </div>
  </section>
}
