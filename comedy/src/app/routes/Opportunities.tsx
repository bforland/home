import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { LoadingBar } from '../components/LoadingBar'
import { TopAppBar } from '../components/TopAppBar'
import { Tabs } from '../components/Tabs'
import { Menu, useMenuId } from '../components/Menu'
import { Icon } from '../components/Icon'
import { TransitionLink } from '../components/TransitionLink'
import type { OpportunityRow, OpportunityType, SubmissionResult, SubmissionRow, TapeRow } from '../lib/database'
import {
  categoryChip, contactLink, deadlineCountdown, dismissReasons, inTab, isOngoing, localToday, opportunityCategories, opportunityDate, opportunitySorts, placeLabel,
  opportunityTabs, sortOpportunities, sortValue, type OpportunitySort, type OpportunityTab,
} from '../lib/opportunities'
import { useCached } from '../lib/useCached'
import {
  fetchLatestScoutRun, fetchOpportunities, fetchProfile, fetchTapes, markApplied, recordResult, setOpportunityStatus,
} from '../lib/opportunitiesApi'

function formatDates(row: OpportunityRow) {
  const start = row.event_start, end = row.event_end
  if (start && end && start !== end) return `${start} to ${end}`
  return start ?? end ?? 'Dates not listed'
}

function ApplyForm({ opportunity, tapes, onDone, onCancel }: { opportunity: OpportunityRow; tapes: TapeRow[]; onDone: () => void; onCancel: () => void }) {
  const [submittedOn, setSubmittedOn] = useState(localToday())
  const [tapeId, setTapeId] = useState(opportunity.recommended_tape_id ?? '')
  const [fee, setFee] = useState(opportunity.fee_usd?.toString() ?? '')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    const feePaid = fee.trim() ? Number(fee) : null
    if (feePaid !== null && (!Number.isFinite(feePaid) || feePaid < 0)) { setError('Fee must be a number, 0 or more'); return }
    try { await markApplied(opportunity.id, { submitted_on: submittedOn, tape_id: tapeId || null, fee_paid_usd: feePaid }); onDone() }
    catch (applyError) { setError(applyError instanceof Error ? applyError.message : String(applyError)) }
  }
  return <form onSubmit={submit} className="panel" noValidate><strong>Record that you applied</strong>
    <label>Submitted on<input type="date" value={submittedOn} onChange={event => setSubmittedOn(event.target.value)} /></label>
    <label>Tape used<select value={tapeId} onChange={event => setTapeId(event.target.value)}><option value="">None / other</option>{tapes.map(tape => <option key={tape.id} value={tape.id}>{tape.title}</option>)}</select></label>
    <label>Fee paid (USD)<input type="number" min="0" step="0.01" value={fee} onChange={event => setFee(event.target.value)} /></label>
    <div className="actions"><button type="submit">Mark applied</button><button type="button" onClick={onCancel}>Cancel</button></div>
    {error && <p role="alert">{error}</p>}</form>
}

function DismissForm({ opportunity, onDone, onCancel }: { opportunity: OpportunityRow; onDone: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState<string>(dismissReasons[0])
  const [detail, setDetail] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    try { await setOpportunityStatus(opportunity.id, 'dismissed', [reason, detail.trim()].filter(Boolean).join(': ')); onDone() }
    catch (dismissError) { setError(dismissError instanceof Error ? dismissError.message : String(dismissError)) }
  }
  return <form onSubmit={submit} className="panel" noValidate><strong>Dismiss</strong>
    <label>Reason<select value={reason} onChange={event => setReason(event.target.value)}>{dismissReasons.map(entry => <option key={entry}>{entry}</option>)}</select></label>
    <label>Details (optional)<input value={detail} onChange={event => setDetail(event.target.value)} /></label>
    <div className="actions"><button type="submit">Dismiss</button><button type="button" onClick={onCancel}>Cancel</button></div>
    {error && <p role="alert">{error}</p>}</form>
}

function ResultForm({ opportunity, submission, onDone }: { opportunity: OpportunityRow; submission: SubmissionRow; onDone: () => void }) {
  const [result, setResult] = useState<SubmissionResult>(submission.result)
  const [notes, setNotes] = useState(submission.result_notes ?? '')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    try { await recordResult(submission.id, opportunity.id, result, notes.trim() || null); onDone() }
    catch (resultError) { setError(resultError instanceof Error ? resultError.message : String(resultError)) }
  }
  return <form onSubmit={submit} className="panel" noValidate><strong>Result (applied {submission.submitted_on})</strong>
    <label>Result<select value={result} onChange={event => setResult(event.target.value as SubmissionResult)}>
      <option value="pending">Pending</option><option value="accepted">Accepted</option><option value="rejected">Rejected</option><option value="no_response">No response</option></select></label>
    <label>Notes<input value={notes} onChange={event => setNotes(event.target.value)} /></label>
    <button type="submit">Save result</button>{error && <p role="alert">{error}</p>}</form>
}

const SORT_KEY = 'comedy.opportunitySort'
function savedSort(): OpportunitySort {
  try {
    const saved = localStorage.getItem(SORT_KEY)
    return opportunitySorts.some(entry => entry.id === saved) ? saved as OpportunitySort : 'deadline'
  } catch { return 'deadline' }
}

function OpportunityCard({ opportunity, tapes, today, sort, onChanged }: { opportunity: OpportunityRow; tapes: TapeRow[]; today: string; sort: OpportunitySort; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'apply' | 'dismiss' | 'result' | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const countdown = deadlineCountdown(opportunity.deadline, today)
  const submission = opportunity.submissions?.[0]
  const done = () => { setMode(null); onChanged() }
  async function changeStatus(status: 'interested' | 'new') {
    try { await setOpportunityStatus(opportunity.id, status); onChanged() } catch (statusError) { setError(String(statusError)) }
  }
  async function copyDraft() {
    try { await navigator.clipboard.writeText(opportunity.draft ?? ''); setCopied(true) } catch { setError('Could not copy. Select the draft text and copy it manually.') }
  }
  const active = opportunity.status === 'new' || opportunity.status === 'interested'
  const ongoing = isOngoing(opportunity.type) && !opportunity.deadline
  const contact = contactLink(opportunity.contact_method, opportunity.contact_detail)
  const contactPerson = [opportunity.contact_name, opportunity.contact_role].filter(Boolean).join(', ')
  const value = sortValue(opportunity, sort)
  return <details className="panel opportunity-card">
    <summary><h2>{opportunity.title}</h2>
      <span className="opportunity-summary-meta">{opportunity.calendar_conflict && <span className="deadline urgent">Conflict · </span>}
        {opportunityDate(opportunity)}{value && <> · <strong>{value}</strong></>}</span></summary>
    <div className="opportunity-body">
    <p><span className="kind-chip">{categoryChip(opportunity.type)}</span> {[opportunity.organizer, placeLabel(opportunity)].filter(Boolean).join(' · ')}</p>
    {ongoing
      ? <p>{opportunity.recurrence ?? 'Ongoing'}{opportunity.fee_usd ? ` · Fee: $${opportunity.fee_usd}` : ''}</p>
      : <><p>{formatDates(opportunity)} · Fee: {opportunity.fee_usd === null ? 'unknown' : opportunity.fee_usd === 0 ? 'free' : `$${opportunity.fee_usd}`}</p>
        <p className={countdown.urgent ? 'deadline urgent' : 'deadline'}>Deadline {opportunity.deadline ?? '—'}: {countdown.text}</p></>}
    {(contactPerson || contact) && <p className="opportunity-contact"><strong>Contact:</strong> {contactPerson}{contactPerson && contact && ' · '}
      {contact && (contact.href ? <a href={contact.href} target="_blank" rel="noreferrer">{contact.label}</a> : contact.label)}</p>}
    {opportunity.how_to_get_booked && <p><strong>How to get booked:</strong> {opportunity.how_to_get_booked}</p>}
    {opportunity.fit_score !== null && <p><strong>Fit {opportunity.fit_score}/100</strong></p>}
    {opportunity.fit_reasons.length > 0 && <ul>{opportunity.fit_reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    {opportunity.missing_assets.length > 0 && <p>Missing: {opportunity.missing_assets.join('; ')}</p>}
    {opportunity.calendar_conflict && <p role="note" className="deadline urgent">Calendar conflict with a logged set.</p>}
    {opportunity.status === 'dismissed' && opportunity.dismiss_reason && <p>Dismissed: {opportunity.dismiss_reason}</p>}
    <div className="actions">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Details & draft'}</button>
      {opportunity.status === 'new' && <button onClick={() => void changeStatus('interested')}>Interested</button>}
      {active && <button onClick={() => setMode('apply')}>Mark applied</button>}
      {active && <button onClick={() => setMode('dismiss')}>Dismiss</button>}
      {opportunity.status === 'applied' && submission && <button onClick={() => setMode('result')}>Record result</button>}
      {(opportunity.status === 'dismissed' || opportunity.status === 'expired') && <button onClick={() => void changeStatus('new')}>Restore</button>}
    </div>
    {mode === 'apply' && <ApplyForm opportunity={opportunity} tapes={tapes} onDone={done} onCancel={() => setMode(null)} />}
    {mode === 'dismiss' && <DismissForm opportunity={opportunity} onDone={done} onCancel={() => setMode(null)} />}
    {mode === 'result' && submission && <ResultForm opportunity={opportunity} submission={submission} onDone={done} />}
    {open && <div className="opportunity-detail">
      {opportunity.eligibility && <p><strong>Eligibility:</strong> {opportunity.eligibility}</p>}
      {opportunity.tape_requirements && <p><strong>Tape requirements:</strong> {Object.entries(opportunity.tape_requirements).map(([key, value]) => `${key.replaceAll('_', ' ')}: ${String(value)}`).join(', ') || 'none listed'}</p>}
      {opportunity.recommended_tape && <p><strong>Recommended tape:</strong> <a href={opportunity.recommended_tape.url} target="_blank" rel="noreferrer">{opportunity.recommended_tape.title}</a></p>}
      {opportunity.deadlines.length > 1 && <ul>{opportunity.deadlines.map(entry => <li key={`${entry.label}${entry.date}`}>{entry.label}: {entry.date}</li>)}</ul>}
      <p>{opportunity.submission_url && <a href={opportunity.submission_url} target="_blank" rel="noreferrer">Official page</a>}
        {opportunity.source_urls.map((url, index) => <span key={url}> · <a href={url} target="_blank" rel="noreferrer">Source {index + 1}</a></span>)}</p>
      {opportunity.draft && <><h3>{opportunity.draft_kind === 'pitch_email' ? 'Pitch email draft' : 'Application cheat sheet'}</h3>
        <pre className="preserve-text draft-text">{opportunity.draft}</pre>
        <button onClick={() => void copyDraft()}>{copied ? 'Copied' : 'Copy draft'}</button></>}
    </div>}
    {error && <p role="alert">{error}</p>}
    </div>
  </details>
}

async function loadOpportunities() {
  const [opportunities, tapes, run, profile] = await Promise.all([fetchOpportunities(), fetchTapes(), fetchLatestScoutRun(), fetchProfile()])
  return { opportunities, tapes, run, profileMissing: profile === null }
}

// Which status tab was open, kept for the session so coming back lands on the same one.
let lastTab: OpportunityTab = 'new'

export function Opportunities() {
  const { data, error, loading, refresh } = useCached('opportunities', loadOpportunities)
  const opportunities = data?.opportunities ?? []
  const tapes = data?.tapes ?? []
  const run = data?.run ?? null
  const profileMissing = data?.profileMissing ?? false
  const [tab, setTabState] = useState<OpportunityTab>(lastTab)
  const setTab = (next: OpportunityTab) => { lastTab = next; setTabState(next) }
  const [category, setCategory] = useState<OpportunityType | 'all'>('all')
  const [sort, setSort] = useState<OpportunitySort>(savedSort)
  const load = refresh

  const today = localToday()
  const inCategory = opportunities.filter(row => category === 'all' || row.type === category)
  const counts = Object.fromEntries(opportunityTabs.map(entry => [entry.id, inCategory.filter(row => inTab(row, entry.id)).length]))
  const visible = sortOpportunities(inCategory.filter(row => inTab(row, tab)), sort)
  function chooseSort(next: OpportunitySort) {
    setSort(next)
    try { localStorage.setItem(SORT_KEY, next) } catch { /* the choice just won't be remembered */ }
  }
  const categoryCounts = new Map(opportunityCategories.map(entry => [entry.type, opportunities.filter(row => row.type === entry.type && inTab(row, tab)).length]))
  const categoryMenu = useMenuId()
  const sortMenu = useMenuId()
  const categoryLabel = opportunityCategories.find(entry => entry.type === category)?.label
  const sortLabel = opportunitySorts.find(entry => entry.id === sort)?.label
  return <section><TopAppBar title="Opportunities" avatar />
    <Tabs label="Opportunity status" panelId="opportunity-list" value={tab} onChange={setTab} tabs={opportunityTabs.map(entry => ({
      id: entry.id, label: entry.label,
      badge: entry.id === 'new' ? (counts.new > 0 && <span className="badge" aria-label={`${counts.new} new`}>{counts.new}</span>) : <span className="tab-count">{counts[entry.id]}</span>,
    }))} />
    {profileMissing && !loading && <p role="note" className="panel">Fill in your profile so the scout can match opportunities. <Link to="/profile">Open profile</Link></p>}
    <p className="scout-run">{run
      ? <>Last scout {new Date(run.finished_at ?? run.started_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {run.saved_count} new · </>
      : <>The scout hasn't run yet · </>}<TransitionLink kind="nav-forward" to="/scout-log">Scout log</TransitionLink></p>
    {/* Filter chips: each opens a menu. A chosen category marks its chip as selected. */}
    <div className="chip-row" role="group" aria-label="Filter and sort">
      <button type="button" className={`filter-chip${category === 'all' ? '' : ' selected'}`} popoverTarget={categoryMenu} aria-haspopup="menu">
        {category !== 'all' && <Icon name="check" size={18} />}{categoryLabel ?? 'Category'}<Icon name="arrow_drop_down" size={18} /></button>
      <Menu id={categoryMenu} label="Category" items={[{ label: 'All categories', checked: category === 'all', onSelect: () => setCategory('all') },
        ...opportunityCategories.filter(entry => entry.type === category || (categoryCounts.get(entry.type) ?? 0) > 0).map(entry =>
          ({ label: `${entry.label} (${categoryCounts.get(entry.type) ?? 0})`, checked: category === entry.type, onSelect: () => setCategory(entry.type) }))]} />
      <button type="button" className="filter-chip" popoverTarget={sortMenu} aria-haspopup="menu">Sort: {sortLabel}<Icon name="arrow_drop_down" size={18} /></button>
      <Menu id={sortMenu} label="Sort by" items={opportunitySorts.map(entry => ({ label: entry.label, checked: sort === entry.id, onSelect: () => chooseSort(entry.id) }))} />
    </div>
    {loading && <LoadingBar label="Loading opportunities" />}{error && <p role="alert">{error}</p>}
    <div id="opportunity-list" role="tabpanel" aria-label={opportunityTabs.find(entry => entry.id === tab)?.label}>
    {data && visible.length === 0 && <p>Nothing here.</p>}
    {visible.length > 0 && <div className="opportunity-grid">{visible.map(row => <OpportunityCard key={row.id} opportunity={row} tapes={tapes} today={today} sort={sort} onChanged={() => void load()} />)}</div>}
    </div>
  </section>
}
