import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { bitLength, formatClock, spansTime, type VersionTime } from '../lib/timing'
import { LoadingBar } from '../components/LoadingBar'
import { useCached } from '../lib/useCached'
import { useNavigate, useParams } from 'react-router-dom'
import { buildBitTree, cleanTitle, type BitRow, type BitTreeNode, type BitUsageRow, type BitWithUsage } from '../lib/bits'
import { createBit, deleteBit, fetchBits, fetchVersionTimes, renameBit } from '../lib/bitsApi'
import { changeSummary, orderVersions, previousVersion, versionDate, versionKind, versionPlace, type BitVersionRow } from '../lib/bitVersions'
import { fetchVersionsForBit } from '../lib/bitVersionsApi'
import { useMediaQuery, WIDE_QUERY } from '../lib/useMediaQuery'
import { BitVersionPane } from '../components/BitVersionPane'
import { NewVersionForm } from '../components/NewVersionForm'
import { Icon } from '../components/Icon'
import { TopAppBar } from '../components/TopAppBar'
import { TransitionLink } from '../components/TransitionLink'
import type { NavKind } from '../lib/navigation'

// On a phone, opening a bit or a version is a new screen that slides in; on a wide screen it only
// fills the next pane, so nothing moves.
function useDrillKind(): NavKind | undefined {
  return useMediaQuery(WIDE_QUERY) ? undefined : 'nav-forward'
}

const lastRun = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null
const usageText = (bit: BitWithUsage) => bit.times_run === 0 ? 'Not run yet' : `${bit.times_run} set${bit.times_run === 1 ? '' : 's'} · last ${lastRun(bit.last_run_at)}`

function BitItem({ bit, subBitCount = 0, toggle, onChanged }: { bit: BitWithUsage; subBitCount?: number; toggle?: ReactNode; onChanged: () => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(bit.title)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault()
    const cleaned = cleanTitle(title)
    if (!cleaned) { setError('A bit needs a name.'); return }
    try { if (cleaned !== bit.title) await renameBit(bit.id, cleaned); setEditing(false); setError(''); onChanged() }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : String(saveError)) }
  }
  async function remove() {
    try { await deleteBit(bit.id); onChanged() } catch (deleteError) { setError(String(deleteError)) }
  }
  if (!editing) return <div className="bit-item">
    <button type="button" className="bit-item-title" onClick={() => { setTitle(bit.title); setEditing(true) }}>{bit.title}</button>
    {toggle}
    <span className="bit-item-usage">{usageText(bit)}</span>
  </div>
  const deleteWarning = [bit.times_run > 0 && `it comes off ${bit.times_run} set${bit.times_run === 1 ? '' : 's'}`, subBitCount > 0 && `its ${subBitCount} sub-bit${subBitCount === 1 ? '' : 's'} go too`].filter(Boolean).join(' and ')
  return <form className="bit-item editing" onSubmit={save} noValidate>
    <label className="visually-hidden" htmlFor={`bit-title-${bit.id}`}>Bit name</label>
    <input id={`bit-title-${bit.id}`} value={title} maxLength={200} autoFocus onChange={event => setTitle(event.target.value)} />
    <div className="actions">
      <button type="submit">Save</button><button type="button" onClick={() => { setEditing(false); setConfirmDelete(false); setError('') }}>Cancel</button>
      {confirmDelete
        ? <button type="button" className="danger" onClick={() => void remove()}>Delete for good</button>
        : <button type="button" className="destructive" onClick={() => setConfirmDelete(true)}>Delete</button>}
    </div>
    {confirmDelete && <p role="note">{deleteWarning ? `Deleting it means ${deleteWarning}.` : 'Delete this bit?'}</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}

// Inline "add a sub-bit" line at the bottom of an open bit. Stays open after adding, for adding several in a row.
function SubBitAdd({ parentId, autoFocus, onAdded }: { parentId: string; autoFocus: boolean; onAdded: () => Promise<void> }) {
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  async function add(event: FormEvent) {
    event.preventDefault()
    const cleaned = cleanTitle(title)
    if (!cleaned) return
    try { await createBit(cleaned, parentId); setTitle(''); setError(''); await onAdded() }
    catch (addError) { setError(addError instanceof Error ? addError.message : String(addError)) }
  }
  return <form className="sub-bit-add" onSubmit={add} noValidate>
    <label className="visually-hidden" htmlFor={`sub-bit-add-${parentId}`}>New sub-bit</label>
    <input id={`sub-bit-add-${parentId}`} value={title} maxLength={200} placeholder="Add a sub-bit" enterKeyHint="done" autoFocus={autoFocus}
      onChange={event => setTitle(event.target.value)} />
    <button type="submit" disabled={!cleanTitle(title)}>Add</button>
    {error && <p role="alert">{error}</p>}
  </form>
}

const shortDay = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''

export function bitMeta(bit: BitWithUsage, length?: { ms: number; starred: boolean } | null) {
  const drafts = bit.draft_count ?? 0
  const parts = [length && formatClock(length.ms), bit.times_run > 0 && `Run ${bit.times_run}×`, drafts > 0 && `${drafts} draft${drafts === 1 ? '' : 's'}`,
    bit.times_run > 0 ? `last ${shortDay(bit.last_run_at)}` : 'never run'].filter(Boolean)
  return <>{length?.starred && <Icon name="star" filled size="1.1em" className="star" label="Starred length" />}{parts.join(' · ')}</>
}

// Rename or delete the selected bit, from the top of its versions.
function BitHeader({ bit, subBitCount, onChanged, onDeleted }: { bit: BitWithUsage; subBitCount: number; onChanged: () => void; onDeleted: () => void }) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(bit.title)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setEditing(false); setConfirmDelete(false); setError(''); setTitle(bit.title) }, [bit.id, bit.title])
  async function save(event: FormEvent) {
    event.preventDefault()
    const cleaned = cleanTitle(title)
    if (!cleaned) { setError('A bit needs a name.'); return }
    try { if (cleaned !== bit.title) await renameBit(bit.id, cleaned); setEditing(false); setError(''); onChanged() }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : String(saveError)) }
  }
  async function remove() {
    try { await deleteBit(bit.id); onDeleted() } catch (deleteError) { setError(String(deleteError)) }
  }
  if (!editing) return <div className="bit-header">
    <h2>{bit.title}</h2>
    <button type="button" className="link-button" onClick={() => setEditing(true)}>Rename or delete</button>
  </div>
  const warning = [bit.times_run > 0 && `it comes off ${bit.times_run} set${bit.times_run === 1 ? '' : 's'}`,
    subBitCount > 0 && `its ${subBitCount} sub-bit${subBitCount === 1 ? '' : 's'} go too`, 'every version of it is deleted'].filter(Boolean).join(', ')
  return <form className="bit-item editing" onSubmit={save} noValidate>
    <label className="visually-hidden" htmlFor={`bit-header-${bit.id}`}>Bit name</label>
    <input id={`bit-header-${bit.id}`} value={title} maxLength={200} autoFocus onChange={event => setTitle(event.target.value)} />
    <div className="actions">
      <button type="submit">Save</button><button type="button" onClick={() => { setEditing(false); setConfirmDelete(false); setError('') }}>Cancel</button>
      {confirmDelete
        ? <button type="button" className="danger" onClick={() => void remove()}>Delete for good</button>
        : <button type="button" className="destructive" onClick={() => setConfirmDelete(true)}>Delete</button>}
    </div>
    {confirmDelete && <p role="note">Deleting it means {warning}.</p>}
    {error && <p role="alert">{error}</p>}
  </form>
}

function BitsPane({ tree, bits, times, query, setQuery, selectedId, onAdded, loading, error }: {
  tree: BitTreeNode[]; bits: BitRow[]; times: VersionTime[]; query: string; setQuery: (query: string) => void; selectedId: string | undefined
  onAdded: (bitId: string | null) => Promise<void>; loading: boolean; error: string
}) {
  const [newTitle, setNewTitle] = useState('')
  const [addError, setAddError] = useState('')
  async function add(event: FormEvent) {
    event.preventDefault()
    const title = cleanTitle(newTitle)
    if (!title) return
    try { await createBit(title); setNewTitle(''); setAddError(''); await onAdded(title) }
    catch (createError) { setAddError(createError instanceof Error ? createError.message : String(createError)) }
  }
  const drill = useDrillKind()
  return <section className="pane bits-pane" aria-label="Bits">
    <div className="pane-head">
      <label className="visually-hidden" htmlFor="bit-search">Search bits</label>
      <input id="bit-search" type="search" value={query} placeholder="Search bits" onChange={event => setQuery(event.target.value)} />
      <form className="bit-add-form" onSubmit={add} noValidate>
        <label className="visually-hidden" htmlFor="bit-new">New bit</label>
        <input id="bit-new" value={newTitle} maxLength={200} placeholder="+ New bit" enterKeyHint="done" onChange={event => setNewTitle(event.target.value)} />
        {cleanTitle(newTitle) && <button type="submit">Add</button>}
      </form>
      {addError && <p role="alert">{addError}</p>}
    </div>
    <div className="pane-body">
      {loading && <LoadingBar label="Loading bits" />}{error && <p role="alert">{error}</p>}
      {!loading && !error && bits.length === 0 && <p className="pane-empty">No bits yet. Open a set and add the bits you ran, or add one above.</p>}
      {!loading && bits.length > 0 && tree.length === 0 && <p className="pane-empty">No bits match "{query}".</p>}
      <ul className="ws-list">{tree.map(node => <li key={node.id}>
        <TransitionLink kind={drill} className={`ws-item${node.id === selectedId ? ' selected' : ''}`} to={`/bits/${node.id}`} aria-current={node.id === selectedId ? 'page' : undefined}>
          <strong>{node.title}</strong><small>{bitMeta(node, bitLength(times, node.id, node.starred_version_id))}</small>
        </TransitionLink>
        {(node.id === selectedId || query.trim() !== '') && node.children.length > 0 && <ul className="ws-sub">
          {node.children.map(child => <li key={child.id}>{child.title}</li>)}
        </ul>}
      </li>)}</ul>
    </div>
  </section>
}

function SubBits({ parent, children, onChanged }: { parent: BitWithUsage; children: BitWithUsage[]; onChanged: () => Promise<void> }) {
  return <details className="sub-bits">
    <summary>{children.length === 0 ? 'Sub-bits' : `${children.length} sub-bit${children.length === 1 ? '' : 's'}`}</summary>
    <ul className="bit-tree-children">{children.map(child => <li key={child.id}><BitItem bit={child} onChanged={() => void onChanged()} /></li>)}
      <li><SubBitAdd parentId={parent.id} autoFocus={false} onAdded={onChanged} /></li></ul>
  </details>
}

function VersionRow({ bitId, version, versions, selected, starred }: { bitId: string; version: BitVersionRow; versions: BitVersionRow[]; selected: boolean; starred: boolean }) {
  const clip = version.set?.audio_path ? spansTime(version.set.transcript_words, version.spans) : null
  const notes = [versionPlace(version), clip && formatClock(clip.durationMs), version.set && version.source === 'manual' && 'edited'].filter(Boolean).join(' · ')
  const drill = useDrillKind()
  return <li><TransitionLink kind={drill} className={`ws-item${selected ? ' selected' : ''}${starred ? ' starred' : ''}`} to={`/bits/${bitId}/${version.id}`} aria-current={selected ? 'page' : undefined}>
    <span className="v-row"><strong>{starred && <Icon name="star" filled size="1.1em" className="star" label="Starred" />}{versionDate(version)}</strong>
      <span className="v-chips">{version.needs_review && <span className="chip check">Check</span>}<span className={`chip${version.set ? '' : ' draft'}`}>{versionKind(version)}</span></span></span>
    <small>{notes}</small>
    <span className="delta">{starred ? 'Starred version' : changeSummary(version, previousVersion(versions, version))}</span>
  </TransitionLink></li>
}

function VersionsPane({ bit, children, versions, loading, selectedVersionId, starredId, onChanged, onDeleted }: {
  bit: BitWithUsage & { draft_count?: number }; children: BitWithUsage[]; versions: BitVersionRow[]; loading: boolean
  selectedVersionId: string | undefined; starredId: string | null; onChanged: () => Promise<void>; onDeleted: () => void
}) {
  const drill = useDrillKind()
  const { starred, others } = orderVersions(versions, starredId)
  const performances = versions.filter(version => version.set_id).length
  const drafts = versions.length - performances
  const firstRun = [...versions].filter(version => version.set_id).sort((left, right) => left.written_on.localeCompare(right.written_on))[0]
  const meta = [`${performances} performance${performances === 1 ? '' : 's'}`, drafts > 0 && `${drafts} draft${drafts === 1 ? '' : 's'}`,
    firstRun && `first run ${versionDate(firstRun)}`].filter(Boolean).join(' · ')
  return <section className="pane versions-pane" aria-label={`Versions of ${bit.title}`}>
    <div className="pane-head">
      <BitHeader bit={bit} subBitCount={children.length} onChanged={() => void onChanged()} onDeleted={onDeleted} />
      <p className="meta">{loading ? 'Loading versions…' : meta}</p>
      <SubBits parent={bit} children={children} onChanged={onChanged} />
      <TransitionLink kind={drill} className="button-link" to={`/bits/${bit.id}/new`}><Icon name="add" size={18} />New version</TransitionLink>
    </div>
    <div className="pane-body">
      {!loading && versions.length === 0 && <p className="pane-empty">No versions yet. They appear here when a set with a transcript includes this bit, or add one by hand.</p>}
      <ul className="ws-list">
        {starred && <VersionRow bitId={bit.id} version={starred} versions={versions} selected={starred.id === selectedVersionId} starred />}
        {starred && others.length > 0 && <li className="ws-divider" aria-hidden="true">All versions</li>}
        {others.map(version => <VersionRow key={version.id} bitId={bit.id} version={version} versions={versions} selected={version.id === selectedVersionId} starred={false} />)}
      </ul>
    </div>
  </section>
}

export function Bits() {
  const { bitId, versionId } = useParams()
  const navigate = useNavigate()
  const wide = useMediaQuery(WIDE_QUERY)
  const [query, setQuery] = useState('')
  const bitsResult = useCached('bits', fetchBits)
  const bits: BitRow[] = bitsResult.data?.bits ?? []
  const usage: BitUsageRow[] = bitsResult.data?.usage ?? []
  const loading = bitsResult.loading
  const error = bitsResult.error
  // Lengths are a nice-to-have: a failure here shouldn't hide the bits.
  const timesResult = useCached('bits:times', () => fetchVersionTimes().catch((timesError: unknown) => {
    console.warn('Could not load bit lengths', timesError)
    return [] as VersionTime[]
  }))
  const times = timesResult.data ?? []
  const versionsResult = useCached(bitId ? `bits:versions:${bitId}` : null, () => fetchVersionsForBit(bitId!))
  const versions: BitVersionRow[] = versionsResult.data ?? []
  const versionsError = versionsResult.error
  const { refresh: refreshBits } = bitsResult
  const { refresh: refreshTimes } = timesResult
  const { refresh: refreshVersions } = versionsResult
  const loadBits = useCallback(async () => { await Promise.all([refreshBits(), refreshTimes()]) }, [refreshBits, refreshTimes])

  const tree = buildBitTree(bits, usage, query)
  const usageById = new Map(usage.map(row => [row.bit_id, row]))
  const selectedRow = bits.find(bit => bit.id === bitId && !bit.parent_id)
  const selected = selectedRow ? { ...selectedRow, times_run: usageById.get(selectedRow.id)?.times_run ?? 0, last_run_at: usageById.get(selectedRow.id)?.last_run_at ?? null, draft_count: usageById.get(selectedRow.id)?.draft_count ?? 0 } : null
  const children = selected ? buildBitTree(bits, usage).find(node => node.id === selected.id)?.children ?? [] : []
  const versionsReady = versionsResult.data !== undefined
  const shownVersions = versionsReady ? versions : []
  const starredId = selectedRow?.starred_version_id ?? null
  const version = shownVersions.find(candidate => candidate.id === versionId) ?? null

  // On a wide screen, opening a bit shows its starred (or latest) version straight away.
  useEffect(() => {
    if (!wide || !bitId || versionId || !versionsReady) return
    const { starred, others } = orderVersions(versions, starredId)
    const first = starred ?? others[0]
    if (first) navigate(`/bits/${bitId}/${first.id}`, { replace: true })
  }, [wide, bitId, versionId, versionsReady, versions, starredId, navigate])

  const reloadAll = useCallback(async () => {
    await Promise.all([loadBits(), refreshVersions()])
  }, [loadBits, refreshVersions])

  async function afterAdd(title: string | null) {
    const result = await fetchBits()
    bitsResult.update(result)
    const added = title && result.bits.find(bit => !bit.parent_id && bit.title.toLowerCase() === title.toLowerCase())
    if (added) navigate(`/bits/${added.id}`)
  }

  const depth = versionId ? 'version' : bitId ? 'versions' : 'bits'
  const show = (pane: typeof depth) => wide || depth === pane
  const missingBit = bitId && !loading && !selected

  // A phone shows one pane at a time, so the bar names the bit and goes back up; a wide screen shows all three.
  const barBack = wide || depth === 'bits' ? undefined : depth === 'versions' ? '/bits' : `/bits/${bitId}`
  const barTitle = barBack === undefined ? 'Bits' : versionId === 'new' ? 'New version' : selected?.title ?? 'Bit'
  return <><TopAppBar title={barTitle} back={barBack} avatar={barBack === undefined} />
  <div className="bits-workspace" data-depth={depth}>
    {show('bits') && <BitsPane tree={tree} bits={bits} times={times} query={query} setQuery={setQuery} selectedId={bitId} onAdded={afterAdd} loading={loading} error={error} />}
    {show('versions') && (selected
      ? <VersionsPane bit={selected} children={children} versions={shownVersions} loading={!versionsReady} selectedVersionId={versionId}
        starredId={starredId} onChanged={reloadAll} onDeleted={() => { navigate('/bits', { replace: true }); void loadBits() }} />
      : <section className="pane versions-pane pane-placeholder"><p className="pane-empty">{missingBit ? 'That bit no longer exists.' : 'Pick a bit to see its versions.'}</p></section>)}
    {show('version') && (selected && versionId === 'new'
      ? <NewVersionForm bitId={selected.id} versions={shownVersions} starredId={starredId} onCreated={reloadAll} />
      : selected && version
        ? <BitVersionPane bitId={selected.id} version={version} versions={shownVersions} starredId={starredId}
          otherBits={bits.filter(bit => !bit.parent_id && bit.id !== selected.id).map(bit => ({ id: bit.id, title: bit.title, lastRunAt: usageById.get(bit.id)?.last_run_at ?? null }))} onChanged={reloadAll} />
        : <section className="pane version-pane pane-placeholder"><p className="pane-empty">
          {versionsError || (versionId && versionsReady ? 'That version no longer exists.' : selected && versionsReady && shownVersions.length === 0 ? 'No versions of this bit yet.' : selected ? '' : 'Versions show here.')}
        </p></section>)}
  </div></>
}
