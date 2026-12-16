import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { buildBitTree, cleanTitle, type BitRow, type BitUsageRow, type BitWithUsage } from '../lib/bits'
import { createBit, deleteBit, fetchBits, renameBit } from '../lib/bitsApi'
import { describeLoadError } from '../lib/loadError'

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
        : <button type="button" onClick={() => setConfirmDelete(true)}>Delete</button>}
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

export function Bits() {
  const [bits, setBits] = useState<BitRow[]>([])
  const [usage, setUsage] = useState<BitUsageRow[]>([])
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [newTitle, setNewTitle] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    try { const result = await fetchBits(); setBits(result.bits); setUsage(result.usage); setError('') }
    catch (loadError) { setError(describeLoadError(loadError)) } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  async function add(event: FormEvent) {
    event.preventDefault()
    const title = cleanTitle(newTitle)
    if (!title) return
    try { await createBit(title); setNewTitle(''); await load() }
    catch (addError) { setError(addError instanceof Error ? addError.message : String(addError)) }
  }

  const tree = buildBitTree(bits, usage, query)
  // Collapsed by default; a search opens everything it matched so the hits are visible.
  const isOpen = (bitId: string) => query.trim() !== '' || expanded.has(bitId)
  const toggle = (bitId: string) => setExpanded(current => {
    const next = new Set(current)
    if (next.has(bitId)) next.delete(bitId); else next.add(bitId)
    return next
  })
  const topLevelCount = bits.filter(bit => !bit.parent_id).length
  return <section><h1>Bits</h1>
    <p className="bits-intro">Every bit and sub-bit you've added to a set, most recently run first. Tap one to rename or delete it, or open it to add sub-bits.</p>
    <form className="bit-add-form" onSubmit={add} noValidate>
      <label>New bit<input value={newTitle} maxLength={200} onChange={event => setNewTitle(event.target.value)} placeholder="Name it" /></label>
      <button type="submit" disabled={!cleanTitle(newTitle)}>Add</button>
    </form>
    {topLevelCount > 5 && <label>Search bits<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>}
    {loading && <p role="status">Loading…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && bits.length === 0 && <p>No bits yet. Open a set and add the bits you ran, or add one above.</p>}
    {!loading && bits.length > 0 && tree.length === 0 && <p>No bits match "{query}".</p>}
    <ul className="bit-tree">{tree.map(node => <li key={node.id}>
      <BitItem bit={node} subBitCount={bits.filter(bit => bit.parent_id === node.id).length} onChanged={() => void load()}
        toggle={<button type="button" className="sub-bit-toggle" aria-expanded={isOpen(node.id)} aria-controls={`sub-bits-${node.id}`}
          onClick={() => toggle(node.id)}>{node.children.length > 0
            ? <><span aria-hidden="true">{isOpen(node.id) ? '▾' : '▸'}</span> {node.children.length} sub-bit{node.children.length === 1 ? '' : 's'}</>
            : isOpen(node.id) ? 'Close' : '+ sub-bit'}</button>} />
      {isOpen(node.id) && <ul className="bit-tree-children" id={`sub-bits-${node.id}`}>{node.children.map(child => <li key={child.id}>
        <BitItem bit={child} onChanged={() => void load()} /></li>)}
        <li><SubBitAdd parentId={node.id} autoFocus={node.children.length === 0 && !query.trim()} onAdded={load} /></li></ul>}
    </li>)}</ul>
  </section>
}
