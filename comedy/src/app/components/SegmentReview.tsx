import { Fragment, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { BitRow } from '../lib/bits'
import { createBit, fetchBits, fetchSetBits } from '../lib/bitsApi'
import { confirmVersion, fetchSegmentBreaks, fetchVersionsForSet, saveSegmentBreaks, saveSetSegments, type SetVersion } from '../lib/bitVersionsApi'
import { splitScheduler } from '../lib/autoSplit'
import { BitPicker } from './BitPicker'
import { LoadingBar } from './LoadingBar'
import { markStale } from '../lib/useCached'
import { formatClock, rangeTime, sectionsIn, type WordTiming } from '../lib/timing'
import {
  breaksOf, colourSlots, mergeWithNext, nudge, planSave, reassign, segmentsFromVersions, sentencesOf, splitAt, type Segment,
} from '../lib/segments'
import { Icon } from './Icon'

type SaveState = 'idle' | 'saving' | 'saved' | 'error'

// The set's transcript as labelled stretches, one per bit, with the tools to correct the split:
// relabel a stretch, move a boundary a sentence at a time, split a stretch, or merge two.
export function SegmentReview({ setId, transcript, highlightBitId, onOutlineChanged, words = null, onPlay, playingKey = null }: {
  setId: string; transcript: string; highlightBitId: string | null; onOutlineChanged: () => void
  words?: WordTiming[] | null; onPlay?: (key: string, startMs: number, endMs?: number) => void; playingKey?: string | null
}) {
  const [segments, setSegments] = useState<Segment[]>([])
  const [versions, setVersions] = useState<SetVersion[]>([])
  const [bits, setBits] = useState<BitRow[]>([])
  const [outlineIds, setOutlineIds] = useState<Set<string>>(new Set())
  const [splitting, setSplitting] = useState<number | null>(null)
  const [lastRun, setLastRun] = useState<Map<string, string | null>>(new Map())
  // Stretches start collapsed to one line; 'flipped' holds the ones opened (or closed) by hand.
  const [allOpen, setAllOpen] = useState(false)
  const [flipped, setFlipped] = useState<Set<number>>(new Set())
  const flip = (start: number) => setFlipped(current => { const next = new Set(current); if (!next.delete(start)) next.add(start); return next })
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const saveChain = useRef(Promise.resolve())
  const highlighted = useRef<HTMLElement | null>(null)

  const load = useCallback(async () => {
    try {
      const [freshVersions, { bits: allBits, usage: allUsage }, outlineRows, breaks] = await Promise.all([fetchVersionsForSet(setId), fetchBits(), fetchSetBits(setId), fetchSegmentBreaks(setId)])
      setVersions(freshVersions)
      setBits(allBits)
      setLastRun(new Map(allUsage.map(row => [row.bit_id, row.last_run_at])))
      setOutlineIds(new Set(outlineRows.map(row => row.bit?.id).filter((id): id is string => Boolean(id))))
      setSegments(segmentsFromVersions(transcript, freshVersions, breaks))
      setError('')
    } catch (loadError) { setError(loadError instanceof Error ? loadError.message : String(loadError)) } finally { setLoaded(true) }
  }, [setId, transcript])
  useEffect(() => { void load() }, [load])
  // A finished automatic split brings new stretches.
  useEffect(() => splitScheduler.subscribe((id, phase, detail) => {
    if (id === setId && phase === 'done' && typeof detail !== 'string' && detail.status === 'split') void load()
  }), [setId, load])
  useEffect(() => {
    if (!loaded || !highlightBitId || !highlighted.current) return
    highlighted.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [loaded, highlightBitId])

  function change(next: Segment[]) {
    if (next === segments) return
    const before = segments
    const plan = planSave(transcript, before, next, versions, outlineIds)
    const breaks = breaksOf(next)
    const breaksChanged = JSON.stringify(breaks) !== JSON.stringify(breaksOf(before))
    setSegments(next)
    setSplitting(null)
    setSaveState('saving')
    // Saves run one after another, so a quick run of edits lands in order.
    saveChain.current = saveChain.current.then(async () => {
      try {
        await saveSetSegments(setId, plan)
        if (breaksChanged) await saveSegmentBreaks(setId, breaks)
        const fresh = await fetchVersionsForSet(setId)
        setVersions(fresh)
        markStale('bits')
        if (plan.add.length || plan.remove.length) {
          setOutlineIds(current => new Set([...[...current].filter(id => !plan.remove.includes(id)), ...plan.add]))
          onOutlineChanged()
        }
        setSaveState('saved')
        setError('')
      } catch (saveError) {
        setSaveState('error')
        setError(saveError instanceof Error ? saveError.message : String(saveError))
        await load()
      }
    })
  }

  async function addAndAssign(title: string, index: number) {
    await createBit(title)
    const { bits: allBits } = await fetchBits()
    setBits(allBits)
    const created = allBits.find(bit => !bit.parent_id && bit.title.toLowerCase() === title.toLowerCase())
    if (created) change(reassign(transcript, segments, index, created.id))
  }

  const topLevel = bits.filter(bit => !bit.parent_id)
  const inSet = topLevel.filter(bit => outlineIds.has(bit.id) || segments.some(segment => segment.bitId === bit.id))
  const inSetIds = new Set(inSet.map(bit => bit.id))
  const pickerBits = topLevel.map(bit => ({ id: bit.id, title: bit.title, lastRunAt: lastRun.get(bit.id) ?? null }))
  const slots = colourSlots(segments)
  const reviewBits = new Set(versions.filter(version => version.needs_review).map(version => version.bit_id))
  const versionOf = (bitId: string) => versions.find(version => version.bit_id === bitId)
  const titleOf = (bitId: string | null) => bitId ? topLevel.find(bit => bit.id === bitId)?.title ?? 'Unknown bit' : 'Not a bit'
  const handTyped = versions.filter(version => !version.spans)
  let highlightAssigned = false

  return <section className="segment-review" aria-labelledby={`segments-${setId}`}>
    <div className="segment-review-head">
      <h2 id={`segments-${setId}`}>Transcript</h2>
      <span className="bits-save-state" role="status">{saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''}</span>
      {segments.length > 1 && <button type="button" className="link-button" onClick={() => { setAllOpen(!allOpen); setFlipped(new Set()) }}>
        {allOpen ? 'Collapse all' : 'Expand all'}</button>}
    </div>
    <p className="segment-help">Each stretch is labelled with its bit; tap one to read it. Change a label, move a boundary up or down a sentence, or split and merge stretches.</p>
    {error && <p role="alert">{error}</p>}
    {!loaded && <LoadingBar label="Loading the transcript" />}
    {segments.map((segment, index) => {
      const slot = segment.bitId ? slots.get(segment.bitId) ?? 0 : null
      const isHighlight = Boolean(highlightBitId && segment.bitId === highlightBitId && !highlightAssigned)
      if (isHighlight) highlightAssigned = true
      const needsCheck = segment.bitId ? reviewBits.has(segment.bitId) : false
      const style = slot === null ? undefined : { '--segment-colour': `var(--series-${slot + 1})` } as CSSProperties
      const isOpen = isHighlight || splitting === index || allOpen !== flipped.has(segment.start)
      const nextOpen = (next: Segment | undefined, nextIndex: number) => Boolean(next && (splitting === nextIndex || allOpen !== flipped.has(next.start)))
      const textId = `segment-text-${segment.start}`
      return <Fragment key={`${segment.start}-${segment.bitId ?? 'none'}`}>
        <article className={`segment${segment.bitId ? '' : ' not-a-bit'}${isHighlight ? ' highlight' : ''}`} style={style}
          ref={isHighlight ? element => { highlighted.current = element } : undefined}>
          <header className="segment-head">
            <button type="button" className="segment-toggle" aria-expanded={isOpen} aria-controls={textId} onClick={() => flip(segment.start)}
              aria-label={isOpen ? 'Collapse this stretch' : 'Expand this stretch'}><Icon name="keyboard_arrow_down" className="segment-chevron" /></button>
            <BitPicker label="Which bit is this?" bits={pickerBits} value={segment.bitId} inSetIds={inSetIds} allowNone
              onPick={bitId => change(reassign(transcript, segments, index, bitId))} onCreate={title => addAndAssign(title, index)} />
            {onPlay && (() => {
              const time = rangeTime(words, segment.start, segment.end)
              const key = `segment-${segment.start}`
              return time && <button type="button" className="play-clip" aria-pressed={playingKey === key} onClick={() => onPlay(key, time.startMs, time.endMs)}>
                <Icon name={playingKey === key ? 'pause' : 'play_arrow'} filled size={20} />{formatClock(time.durationMs)}</button>
            })()}
            {needsCheck && <span className="chip check">Check</span>}
            {isOpen && needsCheck && segment.bitId && <button type="button" className="link-button" onClick={() => {
              const version = versionOf(segment.bitId!)
              if (version) void confirmVersion(version.id).then(load)
            }}>Looks right</button>}
            {isOpen && segment.bitId && <Link className="segment-open" to={`/bits/${segment.bitId}${versionOf(segment.bitId) ? `/${versionOf(segment.bitId)!.id}` : ''}`}>Versions</Link>}
            {isOpen && <button type="button" className="link-button" aria-pressed={splitting === index} onClick={() => setSplitting(splitting === index ? null : index)}>
              {splitting === index ? 'Done' : 'Split'}</button>}
          </header>
          {!isOpen
            ? <button type="button" id={textId} className="segment-preview" onClick={() => flip(segment.start)}>{transcript.slice(segment.start, segment.end).trim()}</button>
            : splitting === index
            ? <div id={textId} className="segment-text splitting">
              <p className="segment-hint">Tap the sentence that should start a new stretch.</p>
              {sentencesOf(transcript, segment).map((sentence, sentenceIndex) => sentenceIndex === 0
                ? <span key={sentence.start}>{transcript.slice(sentence.start, sentence.end)}</span>
                : <button type="button" key={sentence.start} className="sentence" onClick={() => change(splitAt(transcript, segments, index, sentence.start))}>
                  {transcript.slice(sentence.start, sentence.end)}</button>)}
            </div>
            : words?.length && onPlay
              ? <div id={textId} className="segment-text timed">{sectionsIn(transcript, segment.start, segment.end).map(section => {
                const time = rangeTime(words, section.start, section.end)
                return <p key={section.start} className="segment-section">
                  {time && <button type="button" className="section-time" onClick={() => onPlay(`section-${section.start}`, time.startMs)}
                    aria-label={`Play from ${formatClock(time.startMs)}`}>{formatClock(time.startMs)}</button>}
                  {transcript.slice(section.start, section.end).trim()}</p>
              })}</div>
              : <p id={textId} className="segment-text">{transcript.slice(segment.start, segment.end).trim()}</p>}
          <p className="visually-hidden">{titleOf(segment.bitId)}</p>
        </article>
        {index < segments.length - 1 && (isOpen || nextOpen(segments[index + 1], index + 1)) && <div className="segment-boundary" role="group" aria-label="Boundary between stretches">
          <button type="button" onClick={() => change(nudge(transcript, segments, index, -1))} aria-label="Move the boundary up one sentence" title="Move up a sentence"><Icon name="keyboard_arrow_up" size={20} /></button>
          <button type="button" onClick={() => change(mergeWithNext(transcript, segments, index))}>Merge</button>
          <button type="button" onClick={() => change(nudge(transcript, segments, index, 1))} aria-label="Move the boundary down one sentence" title="Move down a sentence"><Icon name="keyboard_arrow_down" size={20} /></button>
        </div>}
      </Fragment>
    })}
    {handTyped.length > 0 && <p className="segment-help">Typed by hand, so not shown in the transcript: {handTyped.map((version, index) => <Fragment key={version.id}>
      {index > 0 && ', '}<Link to={`/bits/${version.bit_id}/${version.id}`}>{titleOf(version.bit_id)}</Link></Fragment>)}.</p>}
  </section>
}
