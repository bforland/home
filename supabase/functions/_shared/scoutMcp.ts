import { computeFingerprint } from './scoutFingerprint.ts'
import { saveOpportunitiesInputSchema, validateOpportunity, validateSaveInput, type OpportunityInput } from './scoutSchema.ts'

export type OpportunityStatus = 'new' | 'interested' | 'dismissed' | 'applied' | 'accepted' | 'rejected' | 'expired'
export interface KnownOpportunity { id: string; fingerprint: string; title: string; status: OpportunityStatus; deadline: string | null }
export interface RunRow { id: number; saved_count: number; updated_count: number; skipped_count: number }

// Everything the handler needs from the database. The Edge Function implements it with the
// service-role client scoped to OWNER_USER_ID; tests implement it in memory.
export interface ScoutStore {
  getProfile(): Promise<Record<string, unknown> | null>
  getTapes(): Promise<Record<string, unknown>[]>
  listOpportunities(): Promise<KnownOpportunity[]>
  listUpcomingSets(fromIso: string, toIso: string): Promise<{ date: string; venue: string | null }[]>
  getLastRunStartedAt(): Promise<string | null>
  createRun(): Promise<number>
  getRun(runId: number): Promise<RunRow | null>
  insertOpportunity(record: Record<string, unknown>): Promise<string>
  updateOpportunity(id: string, record: Record<string, unknown>): Promise<void>
  expireOverdue(today: string): Promise<void>
  updateRun(runId: number, fields: { saved_count: number; updated_count: number; skipped_count: number; finished_at: string; summary?: string }): Promise<void>
}

export interface ScoutDeps { store: ScoutStore; expectedToken: string | undefined; now?: () => Date }

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05']
const UPCOMING_SETS_DAYS = 120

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
    description: 'Start every run here. Returns the comedian profile, tape library, opportunities already known (every status, including dismissed), today in Denver, logged Denver sets for the next 120 days, and a run_id to pass to save_opportunities.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'save_opportunities',
    description: 'Save up to 25 verified opportunities per call with fit scores, contacts and drafts. Call it as often as you like during a run to save in batches; put the run summary on the last call, and call it at least once even if the list is empty. New ones are added; known ones are updated unless the comedian already acted on them. Nothing is submitted anywhere.',
    inputSchema: saveOpportunitiesInputSchema,
  },
]

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }
const toolResult = (payload: unknown, isError = false): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(payload) }], ...(isError ? { isError: true } : {}) })

async function getScoutContext({ store, now }: { store: ScoutStore; now: () => Date }): Promise<ToolResult> {
  const current = now()
  const runId = await store.createRun()
  const profile = await store.getProfile()
  if (!profile) return toolResult({ error: 'profile not filled in', run_id: runId, next_step: 'Call save_opportunities with an empty list and a summary saying the profile is missing, then stop.' }, true)
  const [tapes, known, sets, lastRunAt] = await Promise.all([
    store.getTapes(),
    store.listOpportunities(),
    store.listUpcomingSets(current.toISOString(), new Date(current.getTime() + UPCOMING_SETS_DAYS * 86400000).toISOString()),
    store.getLastRunStartedAt(),
  ])
  return toolResult({
    run_id: runId,
    today: denverDate(current),
    profile,
    tapes,
    known_opportunities: known.map(({ fingerprint, title, status, deadline }) => ({ fingerprint, title, status, deadline })),
    logged_denver_sets: sets,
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
      } catch (error) {
        console.error('scout-mcp tool failed', error)
        return jsonRpcResponse(id, toolResult({ error: 'internal error; try again' }, true))
      }
      return jsonRpcError(id, -32602, `Unknown tool: ${String(name)}`)
    }
    default: return jsonRpcError(id, -32601, `Method not found: ${method}`)
  }
}
