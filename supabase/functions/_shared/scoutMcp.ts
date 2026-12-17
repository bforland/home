import { computeFingerprint } from './scoutFingerprint.ts'
import { describeSchedule, micFingerprint, micJsonSchema, validateMicInput, type MicInput, type MicSchedule } from './micSchedule.ts'
import { saveOpportunitiesInputSchema, validateOpportunity, validateSaveInput, type OpportunityInput } from './scoutSchema.ts'

export type OpportunityStatus = 'new' | 'interested' | 'dismissed' | 'applied' | 'accepted' | 'rejected' | 'expired'
export interface KnownOpportunity { id: string; fingerprint: string; title: string; status: OpportunityStatus; deadline: string | null }
export interface KnownMic extends MicSchedule { id: string; fingerprint: string; title: string; venue_name: string; source: 'manual' | 'scout'; active: boolean }
export interface WatchVenue { name: string; url: string | null; notes: string | null }
// An open mic occurrence imported from denverstandup.com (public.listings, kind open_mic).
export interface ListedOpenMicRow { title: string; venue_name: string | null; city: string | null; starts_at: string }
export interface RunRow { id: number; saved_count: number; updated_count: number; skipped_count: number }

// Everything the handler needs from the database. The Edge Function implements it with the
// service-role client scoped to OWNER_USER_ID; tests implement it in memory.
export interface ScoutStore {
  getProfile(): Promise<Record<string, unknown> | null>
  getTapes(): Promise<Record<string, unknown>[]>
  listOpportunities(): Promise<KnownOpportunity[]>
  listUpcomingSets(fromIso: string, toIso: string): Promise<{ date: string; venue: string | null }[]>
  listListedOpenMics(fromIso: string, toIso: string): Promise<ListedOpenMicRow[]>
  listMics(): Promise<KnownMic[]>
  insertMic(record: Record<string, unknown>): Promise<string>
  updateMic(id: string, record: Record<string, unknown>): Promise<void>
  listWatchVenues(): Promise<WatchVenue[]>
  insertWatchVenue(record: WatchVenue & { source: 'scout' }): Promise<void>
  getLastRunStartedAt(): Promise<string | null>
  createRun(): Promise<number>
  getRun(runId: number): Promise<RunRow | null>
  insertOpportunity(record: Record<string, unknown>): Promise<string>
  updateOpportunity(id: string, record: Record<string, unknown>): Promise<void>
  expireOverdue(today: string): Promise<void>
  updateRun(runId: number, fields: { saved_count: number; updated_count: number; skipped_count: number; finished_at: string; summary?: string }): Promise<void>
}

// One entry per mic (title and venue), with its next date, so the scout can tell which mics the
// tracker already imports and save only the ones it finds elsewhere.
export function summarizeListedOpenMics(rows: ListedOpenMicRow[]) {
  const byMic = new Map<string, { title: string; venue: string | null; city: string | null; next_date: string }>()
  for (const row of [...rows].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const key = micFingerprint(row.title, row.venue_name ?? '')
    if (!byMic.has(key)) byMic.set(key, { title: row.title, venue: row.venue_name, city: row.city, next_date: denverDate(new Date(row.starts_at)) })
  }
  return [...byMic.values()]
}

export interface ScoutDeps { store: ScoutStore; expectedToken: string | undefined; now?: () => Date }

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const UPCOMING_SETS_DAYS = 120
const LISTED_OPEN_MIC_DAYS = 35
const MAX_MICS_PER_CALL = 25

export function bearerMatches(header: string | null, expectedToken: string | undefined): boolean {
  if (!expectedToken || expectedToken.length < 16) return false // Fail closed on a missing or weak secret.
  const presented = header?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!presented) return false
  let difference = presented.length ^ expectedToken.length
  const length = Math.max(presented.length, expectedToken.length)
  for (let index = 0; index < length; index += 1) difference |= (presented.charCodeAt(index) || 0) ^ (expectedToken.charCodeAt(index) || 0)
  return difference === 0
}

export function denverDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

const tools = [
  {
    name: 'get_scout_context',
    description: 'Start every run here. Returns the comedian profile, tape library, opportunities already known (every status, including dismissed), today in Denver, logged Denver sets for the next 120 days, open mics already imported from denverstandup.com for the next 35 days (listed_open_mics), mics already saved by you or the comedian (known_mics), venues to check every run (watch_venues), and a run_id to pass to save_opportunities and save_open_mics.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'save_opportunities',
    description: 'Save up to 25 verified opportunities per call with fit scores, contacts and drafts. Call it as often as you like during a run to save in batches; put the run summary on the last call, and call it at least once even if the list is empty. New ones are added; known ones are updated unless the comedian already acted on them. Nothing is submitted anywhere.',
    inputSchema: saveOpportunitiesInputSchema,
  },
  {
    name: 'save_open_mics',
    description: 'Save open mics and open stages that are not in listed_open_mics, and venues worth checking every run. Mics go straight into the comedian\'s mic list and calendar of listings. A mic already in known_mics that you saved before is updated; one the comedian added or switched off is left alone. Watch venues are added once by name. Nothing is submitted anywhere.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['run_id'],
      properties: {
        run_id: { type: 'integer', description: 'run_id returned by get_scout_context' },
        mics: { type: 'array', maxItems: MAX_MICS_PER_CALL, items: micJsonSchema },
        watch_venues: {
          type: 'array', maxItems: MAX_MICS_PER_CALL,
          items: {
            type: 'object', additionalProperties: false, required: ['name'],
            properties: {
              name: { type: 'string', maxLength: 200, description: 'Venue or producer, e.g. "Spirit Hound Highlands"' },
              url: { type: 'string', description: 'The page to check for new mic dates (events calendar, Instagram, Linktree)' },
              notes: { type: 'string', maxLength: 1000, description: 'What to look for there, e.g. "Cloudy Eyed Comedy runs one-off mics here"' },
            },
          },
        },
      },
    },
  },
]

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }
const toolResult = (payload: unknown, isError = false): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(payload) }], ...(isError ? { isError: true } : {}) })

async function getScoutContext({ store, now }: { store: ScoutStore; now: () => Date }): Promise<ToolResult> {
  const current = now()
  const runId = await store.createRun()
  const profile = await store.getProfile()
  if (!profile) return toolResult({ error: 'profile not filled in', run_id: runId, next_step: 'Call save_opportunities with an empty list and a summary saying the profile is missing, then stop.' }, true)
  const [tapes, known, sets, listedMics, mics, watchVenues, lastRunAt] = await Promise.all([
    store.getTapes(),
    store.listOpportunities(),
    store.listUpcomingSets(current.toISOString(), new Date(current.getTime() + UPCOMING_SETS_DAYS * 86400000).toISOString()),
    store.listListedOpenMics(current.toISOString(), new Date(current.getTime() + LISTED_OPEN_MIC_DAYS * 86400000).toISOString()),
    store.listMics(),
    store.listWatchVenues(),
    store.getLastRunStartedAt(),
  ])
  return toolResult({
    run_id: runId,
    today: denverDate(current),
    profile,
    tapes,
    known_opportunities: known.map(({ fingerprint, title, status, deadline }) => ({ fingerprint, title, status, deadline })),
    logged_denver_sets: sets,
    listed_open_mics: summarizeListedOpenMics(listedMics),
    known_mics: mics.map(mic => ({ title: mic.title, venue: mic.venue_name, schedule: describeSchedule(mic), added_by: mic.source === 'scout' ? 'scout' : 'comedian', active: mic.active })),
    watch_venues: watchVenues,
    last_run_at: lastRunAt,
  })
}

const EDITABLE_STATUSES: OpportunityStatus[] = ['new', 'interested']

function factualFields(input: OpportunityInput) {
  return {
    title: input.title, organizer: input.organizer, type: input.type, location: input.location,
    // Left out when the scout gives none, so a later save never wipes a distance already stored.
    ...(input.distance_miles === null ? {} : { distance_miles: input.distance_miles }),
    event_start: input.event_start, event_end: input.event_end, deadline: input.deadline, deadlines: input.deadlines,
    fee_usd: input.fee_usd, tape_requirements: input.tape_requirements, eligibility: input.eligibility,
    submission_url: input.submission_url, source_urls: input.source_urls,
    fit_score: input.fit_score, fit_reasons: input.fit_reasons, recommended_tape_id: input.recommended_tape_id,
    missing_assets: input.missing_assets, calendar_conflict: input.calendar_conflict,
    draft_kind: input.draft_kind, draft: input.draft,
    contact_name: input.contact_name, contact_role: input.contact_role, contact_method: input.contact_method,
    contact_detail: input.contact_detail, how_to_get_booked: input.how_to_get_booked, recurrence: input.recurrence,
  }
}

async function saveOpportunities({ store, now }: { store: ScoutStore; now: () => Date }, args: unknown): Promise<ToolResult> {
  const parsed = validateSaveInput(args)
  if (!parsed.ok) return toolResult({ error: parsed.message }, true)
  const { run_id: runId, opportunities, summary } = parsed.value
  const run = await store.getRun(runId)
  if (!run) return toolResult({ error: `unknown run_id ${runId}; call get_scout_context first` }, true)

  const today = denverDate(now())
  const tapeIds = new Set((await store.getTapes()).map(tape => String(tape.id)))
  const known = new Map((await store.listOpportunities()).map(row => [row.fingerprint, row]))
  let saved = 0, updated = 0, skipped = 0
  const errors: { index: number; message: string }[] = []

  for (const [index, raw] of opportunities.entries()) {
    const validated = validateOpportunity(raw)
    if (!validated.ok) { errors.push({ index, message: validated.message }); continue }
    const input = validated.value
    if (input.deadline && input.deadline < today) { errors.push({ index, message: `deadline ${input.deadline} has already passed` }); continue }
    if (input.recommended_tape_id && !tapeIds.has(input.recommended_tape_id)) { errors.push({ index, message: 'recommended_tape_id is not one of your tapes' }); continue }
    try {
      const fingerprint = computeFingerprint(input)
      const existing = known.get(fingerprint)
      if (!existing) {
        const id = await store.insertOpportunity({ ...factualFields(input), fingerprint, status: 'new', first_seen_run_id: runId, last_seen_run_id: runId })
        known.set(fingerprint, { id, fingerprint, title: input.title, status: 'new', deadline: input.deadline })
        saved += 1
      } else if (EDITABLE_STATUSES.includes(existing.status)) {
        // Never touches status; only facts, fit and draft.
        await store.updateOpportunity(existing.id, { ...factualFields(input), last_seen_run_id: runId })
        updated += 1
      } else {
        skipped += 1
      }
    } catch (error) {
      errors.push({ index, message: `could not save: ${error instanceof Error ? error.message : String(error)}` })
    }
  }

  await store.expireOverdue(today)
  await store.updateRun(runId, {
    saved_count: run.saved_count + saved, updated_count: run.updated_count + updated, skipped_count: run.skipped_count + skipped,
    finished_at: now().toISOString(), ...(summary ? { summary } : {}),
  })
  return toolResult({ saved, updated, skipped, errors })
}

function micRecord(input: MicInput) {
  return {
    title: input.title, venue_name: input.venue_name, address: input.address, city: input.city, state: input.state,
    recurrence: input.recurrence, weekday: input.weekday, week_of_month: input.week_of_month, on_date: input.on_date,
    start_time: input.start_time, signup: input.signup, source_url: input.source_url, notes: input.notes,
  }
}

function watchVenueInput(raw: unknown): { ok: true; value: WatchVenue } | { ok: false; message: string } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, message: 'watch venue must be an object' }
  const { name, url, notes, ...rest } = raw as Record<string, unknown>
  if (Object.keys(rest).length) return { ok: false, message: `unknown key(s) ${Object.keys(rest).join(', ')}` }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 200) return { ok: false, message: 'name is required (at most 200 characters)' }
  let cleanUrl: string | null = null
  if (url !== undefined && url !== null && url !== '') {
    try {
      const parsed = new URL(String(url))
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error()
      cleanUrl = parsed.href
    } catch { return { ok: false, message: 'url must be a web address' } }
  }
  if (notes !== undefined && notes !== null && (typeof notes !== 'string' || notes.length > 1000)) return { ok: false, message: 'notes must be text of at most 1000 characters' }
  return { ok: true, value: { name: name.trim(), url: cleanUrl, notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null } }
}

async function saveOpenMics({ store, now }: { store: ScoutStore; now: () => Date }, args: unknown): Promise<ToolResult> {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return toolResult({ error: 'arguments must be an object' }, true)
  const { run_id: runId, mics = [], watch_venues: venues = [], ...rest } = args as Record<string, unknown>
  if (Object.keys(rest).length) return toolResult({ error: `unknown key(s) ${Object.keys(rest).join(', ')}` }, true)
  if (typeof runId !== 'number' || !Number.isInteger(runId)) return toolResult({ error: 'run_id must be the integer from get_scout_context' }, true)
  if (!Array.isArray(mics) || mics.length > MAX_MICS_PER_CALL) return toolResult({ error: `mics must be an array of at most ${MAX_MICS_PER_CALL}` }, true)
  if (!Array.isArray(venues) || venues.length > MAX_MICS_PER_CALL) return toolResult({ error: `watch_venues must be an array of at most ${MAX_MICS_PER_CALL}` }, true)
  if (!await store.getRun(runId)) return toolResult({ error: `unknown run_id ${runId}; call get_scout_context first` }, true)

  const today = denverDate(now())
  const known = new Map((await store.listMics()).map(mic => [mic.fingerprint, mic]))
  let saved = 0, updated = 0, skipped = 0
  const errors: { item: string; message: string }[] = []
  for (const [index, raw] of mics.entries()) {
    const validated = validateMicInput(raw, { requireSourceUrl: true })
    if (!validated.ok) { errors.push({ item: `mics[${index}]`, message: validated.message }); continue }
    const input = validated.value
    if (input.recurrence === 'once' && input.on_date! < today) { errors.push({ item: `mics[${index}]`, message: `on_date ${input.on_date} has already passed` }); continue }
    try {
      const fingerprint = micFingerprint(input.title, input.venue_name)
      const existing = known.get(fingerprint)
      if (!existing) {
        const id = await store.insertMic({ ...micRecord(input), source: 'scout', scout_run_id: runId })
        known.set(fingerprint, { ...input, id, fingerprint, source: 'scout', active: true })
        saved += 1
      } else if (existing.source === 'scout' && existing.active) {
        // Facts only; never switches a mic back on.
        await store.updateMic(existing.id, { ...micRecord(input), scout_run_id: runId })
        updated += 1
      } else {
        skipped += 1
      }
    } catch (error) {
      errors.push({ item: `mics[${index}]`, message: `could not save: ${error instanceof Error ? error.message : String(error)}` })
    }
  }

  const watched = new Set((await store.listWatchVenues()).map(venue => venue.name.trim().toLowerCase()))
  let venuesAdded = 0
  for (const [index, raw] of venues.entries()) {
    const validated = watchVenueInput(raw)
    if (!validated.ok) { errors.push({ item: `watch_venues[${index}]`, message: validated.message }); continue }
    if (watched.has(validated.value.name.toLowerCase())) continue
    try {
      await store.insertWatchVenue({ ...validated.value, source: 'scout' })
      watched.add(validated.value.name.toLowerCase())
      venuesAdded += 1
    } catch (error) {
      errors.push({ item: `watch_venues[${index}]`, message: `could not save: ${error instanceof Error ? error.message : String(error)}` })
    }
  }
  return toolResult({ mics_saved: saved, mics_updated: updated, mics_skipped: skipped, watch_venues_added: venuesAdded, errors })
}

function jsonRpcResponse(id: unknown, result: unknown) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), { status: 200, headers: { 'Content-Type': 'application/json' } })
}
function jsonRpcError(id: unknown, code: number, message: string, status = 200) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }), { status, headers: { 'Content-Type': 'application/json' } })
}

// Minimal stateless Streamable HTTP MCP server: one JSON response per POST, no sessions, no SSE.
export async function handleScoutRequest(request: Request, { store, expectedToken, now = () => new Date() }: ScoutDeps): Promise<Response> {
  if (!bearerMatches(request.headers.get('Authorization'), expectedToken)) return new Response(null, { status: 401 })
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })

  let message: unknown
  try { message = await request.json() } catch { return jsonRpcError(null, -32700, 'Parse error', 400) }
  if (typeof message !== 'object' || message === null || Array.isArray(message)) return jsonRpcError(null, -32600, 'Invalid request', 400)
  const { id, method, params } = message as { id?: unknown; method?: unknown; params?: Record<string, unknown> }
  if (typeof method !== 'string') return new Response(null, { status: 202 }) // A response or malformed message; nothing to answer.
  if (id === undefined) return new Response(null, { status: 202 }) // Notification.

  switch (method) {
    case 'initialize': {
      const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : ''
      return jsonRpcResponse(id, {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'scout-mcp', version: '1.0.0' },
      })
    }
    case 'ping': return jsonRpcResponse(id, {})
    case 'tools/list': return jsonRpcResponse(id, { tools })
    case 'tools/call': {
      const name = params?.name
      try {
        if (name === 'get_scout_context') return jsonRpcResponse(id, await getScoutContext({ store, now }))
        if (name === 'save_opportunities') return jsonRpcResponse(id, await saveOpportunities({ store, now }, params?.arguments ?? {}))
        if (name === 'save_open_mics') return jsonRpcResponse(id, await saveOpenMics({ store, now }, params?.arguments ?? {}))
      } catch (error) {
        console.error('scout-mcp tool failed', error)
        return jsonRpcResponse(id, toolResult({ error: 'internal error; try again' }, true))
      }
      return jsonRpcError(id, -32602, `Unknown tool: ${String(name)}`)
    }
    default: return jsonRpcError(id, -32601, `Method not found: ${method}`)
  }
}
