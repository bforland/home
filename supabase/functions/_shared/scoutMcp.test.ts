import { describe, expect, it } from 'vitest'
import { bearerMatches, handleScoutRequest, type KnownMic, type KnownOpportunity, type RunRow, type ScoutStore, type WatchVenue } from './scoutMcp'

const TOKEN = 'test-token-0123456789abcdef'
const TAPE_ID = '11111111-1111-4111-8111-111111111111'
const now = () => new Date('2026-12-16T18:00:00Z') // 11:00 in Denver, 2026-12-16

function memoryStore(overrides: { profile?: Record<string, unknown> | null } = {}) {
  const opportunities = new Map<string, KnownOpportunity & Record<string, unknown>>()
  const runs = new Map<number, RunRow & Record<string, unknown>>()
  const mics = new Map<string, KnownMic & Record<string, unknown>>()
  const watchVenues: (WatchVenue & { source?: string })[] = [{ name: 'The Bug Theatre', url: 'https://www.bugtheatre.org/', notes: null }]
  const calls: string[] = []
  let counter = 0
  const store: ScoutStore = {
    getProfile: async () => overrides.profile === undefined ? { owner_id: 'owner', home_city: 'Denver, CO' } : overrides.profile,
    getTapes: async () => [{ id: TAPE_ID, title: 'Clean 5' }],
    listOpportunities: async () => [...opportunities.values()],
    listUpcomingSets: async () => [{ date: '2026-12-20', venue: 'Comedy Works' }],
    listListedOpenMics: async () => [
      { title: 'Cloudy Eyed Comedy Open Mic', venue_name: 'Spirit Hound Highlands', city: 'Denver', starts_at: '2026-12-26T03:00:00Z' },
      { title: 'Cloudy Eyed Comedy Open Mic', venue_name: 'Spirit Hound Highlands', city: 'Denver', starts_at: '2026-12-19T03:00:00Z' },
      { title: 'RISE & Shine Open Mic', venue_name: 'RISE Comedy', city: 'Denver', starts_at: '2026-12-17T02:00:00Z' },
    ],
    listMics: async () => [...mics.values()],
    insertMic: async record => {
      counter += 1
      const id = `mic-${counter}`
      const fingerprint = `${String(record.title).toLowerCase()}|${String(record.venue_name).toLowerCase()}`.replace(/[^a-z0-9|]+/g, ' ').trim()
      mics.set(id, { id, fingerprint, active: true, ...record } as never)
      calls.push('insertMic')
      return id
    },
    updateMic: async (id, record) => { Object.assign(mics.get(id)!, record); calls.push('updateMic') },
    listWatchVenues: async () => watchVenues.map(({ name, url, notes }) => ({ name, url, notes })),
    insertWatchVenue: async record => { watchVenues.push(record) },
    getLastRunStartedAt: async () => '2026-12-12T13:00:00Z',
    createRun: async () => { counter += 1; runs.set(counter, { id: counter, saved_count: 0, updated_count: 0, skipped_count: 0 }); return counter },
    getRun: async runId => runs.get(runId) ?? null,
    insertOpportunity: async record => { counter += 1; const id = `opp-${counter}`; opportunities.set(id, { id, ...record } as never); calls.push('insert'); return id },
    updateOpportunity: async (id, record) => { Object.assign(opportunities.get(id)!, record); calls.push('update') },
    expireOverdue: async today => {
      for (const row of opportunities.values()) if (row.status === 'new' && row.deadline && row.deadline < today) row.status = 'expired'
    },
    updateRun: async (runId, fields) => { Object.assign(runs.get(runId)!, fields) },
  }
  return { store, opportunities, runs, calls, mics, watchVenues }
}

function rpc(body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` }, method = 'POST') {
  return new Request('https://x.test/functions/v1/scout-mcp', { method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'POST' ? JSON.stringify(body) : undefined })
}
async function call(deps: ReturnType<typeof memoryStore>, name: string, args: unknown) {
  const response = await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }), { store: deps.store, expectedToken: TOKEN, now })
  const body = await response.json() as { result: { content: { text: string }[]; isError?: boolean } }
  return { isError: body.result.isError === true, payload: JSON.parse(body.result.content[0].text) }
}
const opportunity = (patch: Record<string, unknown> = {}) => ({
  title: 'Denver Comedy Festival 2027', type: 'festival', submission_url: 'https://www.denverfest.example/submit', event_start: '2027-06-10',
  deadline: '2027-02-01', fit_score: 80, fit_reasons: ['Clean set'], draft_kind: 'application_cheat_sheet', draft: 'Draft', ...patch,
})

describe('bearerMatches', () => {
  it.each([[null], [''], ['Bearer'], ['Bearer wrong-token-0123456789abcdef'], [`Basic ${TOKEN}`], [`Bearer ${TOKEN}x`]])('rejects %s', header => {
    expect(bearerMatches(header, TOKEN)).toBe(false)
  })
  it('accepts the exact token and fails closed without a strong secret', () => {
    expect(bearerMatches(`Bearer ${TOKEN}`, TOKEN)).toBe(true)
    expect(bearerMatches('Bearer short', 'short')).toBe(false)
    expect(bearerMatches(`Bearer ${TOKEN}`, undefined)).toBe(false)
  })
})

describe('transport and auth', () => {
  it('returns 401 with an empty body for a missing or wrong bearer, and never reaches the store', async () => {
    const { store } = memoryStore()
    for (const headers of [{}, { Authorization: 'Bearer nope' }] as Record<string, string>[]) {
      const response = await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers), { store, expectedToken: TOKEN })
      expect(response.status).toBe(401)
      expect(await response.text()).toBe('')
    }
  })
  it('answers initialize, tools/list (exactly three tools) and notifications', async () => {
    const { store } = memoryStore()
    const deps = { store, expectedToken: TOKEN }
    const init = await (await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }), deps)).json() as { result: { protocolVersion: string } }
    expect(init.result.protocolVersion).toBe('2025-03-26')
    const list = await (await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), deps)).json() as { result: { tools: { name: string }[] } }
    expect(list.result.tools.map(tool => tool.name)).toEqual(['get_scout_context', 'save_opportunities', 'save_open_mics'])
    expect((await handleScoutRequest(rpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), deps)).status).toBe(202)
  })
  it('rejects GET, batches, bad JSON, unknown methods and tools', async () => {
    const { store } = memoryStore()
    const deps = { store, expectedToken: TOKEN }
    expect((await handleScoutRequest(rpc(null, undefined, 'GET'), deps)).status).toBe(405)
    expect((await handleScoutRequest(rpc([{ jsonrpc: '2.0', id: 1, method: 'ping' }]), deps)).status).toBe(400)
    expect((await handleScoutRequest(new Request('https://x.test/', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` }, body: '{' }), deps)).status).toBe(400)
    const unknownMethod = await (await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' }), deps)).json() as { error: { code: number } }
    expect(unknownMethod.error.code).toBe(-32601)
    const unknownTool = await (await handleScoutRequest(rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'send_email' } }), deps)).json() as { error: { code: number } }
    expect(unknownTool.error.code).toBe(-32602)
  })
})

describe('get_scout_context', () => {
  it('returns profile, tapes, known opportunities of every status, Denver today and a run id', async () => {
    const deps = memoryStore()
    deps.opportunities.set('a', { id: 'a', fingerprint: 'f|a|2027', title: 'Dismissed one', status: 'dismissed', deadline: null, secret_draft: 'x' })
    const { isError, payload } = await call(deps, 'get_scout_context', {})
    expect(isError).toBe(false)
    expect(payload).toMatchObject({ run_id: 1, today: '2026-12-16', last_run_at: '2026-12-12T13:00:00Z', tapes: [{ id: TAPE_ID }], logged_denver_sets: [{ date: '2026-12-20', venue: 'Comedy Works' }] })
    expect(payload.known_opportunities).toEqual([{ fingerprint: 'f|a|2027', title: 'Dismissed one', status: 'dismissed', deadline: null }])
  })
  it('errors with the run id when the profile is not filled in', async () => {
    const deps = memoryStore({ profile: null })
    const { isError, payload } = await call(deps, 'get_scout_context', {})
    expect(isError).toBe(true)
    expect(payload).toMatchObject({ error: 'profile not filled in', run_id: 1 })
    const saved = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [], summary: 'Profile missing.' })
    expect(saved.payload).toEqual({ saved: 0, updated: 0, skipped: 0, errors: [] })
    expect(deps.runs.get(1)).toMatchObject({ summary: 'Profile missing.' })
  })
})

describe('save_opportunities', () => {
  it('rejects an unknown run id and invalid arguments', async () => {
    const deps = memoryStore()
    expect((await call(deps, 'save_opportunities', { run_id: 99, opportunities: [] })).isError).toBe(true)
    expect((await call(deps, 'save_opportunities', { run_id: 1, opportunities: Array(26).fill({}) })).isError).toBe(true)
  })
  it('saves new records with a server-side fingerprint and run counts', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    const { payload } = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ recommended_tape_id: TAPE_ID })], summary: 'One found.' })
    expect(payload).toEqual({ saved: 1, updated: 0, skipped: 0, errors: [] })
    const row = [...deps.opportunities.values()][0]
    expect(row).toMatchObject({ fingerprint: 'denverfest.example|denver festival|2027', status: 'new', first_seen_run_id: 1 })
    expect(deps.runs.get(1)).toMatchObject({ saved_count: 1, summary: 'One found.' })
    expect(deps.runs.get(1)!.finished_at).toBeTruthy()
  })
  it('keeps an earlier summary when a later batch omits one', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity()], summary: 'First batch summary.' })
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ title: 'Another Fest', submission_url: 'https://other.example/' })] })
    expect(deps.runs.get(1)).toMatchObject({ summary: 'First batch summary.', saved_count: 2 })
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [], summary: 'Final summary.' })
    expect(deps.runs.get(1)!.summary).toBe('Final summary.')
  })
  it('reports per-record errors without aborting the rest', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    const { payload } = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [
      { ...opportunity(), extra: 1 },
      opportunity({ title: 'Past deadline', deadline: '2026-12-01' }),
      opportunity({ title: 'Wrong tape', recommended_tape_id: '22222222-2222-4222-8222-222222222222' }),
      opportunity({ title: 'Good one' }),
    ] })
    expect(payload.saved).toBe(1)
    expect(payload.errors.map((error: { index: number }) => error.index)).toEqual([0, 1, 2])
  })
  it('treats "2027" and "Annual" listings of one festival as the same opportunity', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity()] })
    const { payload } = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ title: 'The Annual Denver Festival', deadline: '2027-03-01', fee_usd: 40 })] })
    expect(payload).toMatchObject({ saved: 0, updated: 1 })
    expect(deps.opportunities.size).toBe(1)
    expect([...deps.opportunities.values()][0]).toMatchObject({ deadline: '2027-03-01', fee_usd: 40, status: 'new' })
  })
  it('stores distance_miles, and a later save without one keeps the stored distance', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ location: 'Boulder, CO', distance_miles: 28 })] })
    const row = [...deps.opportunities.values()][0]
    expect(row).toMatchObject({ location: 'Boulder, CO', distance_miles: 28 })
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ location: 'Boulder, CO', fee_usd: 30 })] })
    expect(row).toMatchObject({ fee_usd: 30, distance_miles: 28 })
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ location: 'Boulder, CO', distance_miles: 29.5 })] })
    expect(row.distance_miles).toBe(29.5)
  })
  it('leaves distance_miles out of a new row when the scout gives none', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity()] })
    expect([...deps.opportunities.values()][0]).not.toHaveProperty('distance_miles')
  })
  it('updates an interested row without touching its status', async () => {
    const deps = memoryStore()
    await call(deps, 'save_opportunities', { run_id: (await call(deps, 'get_scout_context', {})).payload.run_id, opportunities: [opportunity()] })
    const row = [...deps.opportunities.values()][0]
    row.status = 'interested'
    const { payload } = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ fee_usd: 25 })] })
    expect(payload).toMatchObject({ updated: 1 })
    expect(row).toMatchObject({ status: 'interested', fee_usd: 25 })
  })
  it.each(['dismissed', 'applied', 'accepted', 'rejected', 'expired'] as const)('skips %s rows entirely', async status => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity()] })
    const row = [...deps.opportunities.values()][0]
    row.status = status
    deps.calls.length = 0
    const { payload } = await call(deps, 'save_opportunities', { run_id: 1, opportunities: [opportunity({ fee_usd: 99 })] })
    expect(payload).toMatchObject({ saved: 0, updated: 0, skipped: 1 })
    expect(deps.calls).toEqual([])
    expect(row.status).toBe(status)
    expect(row.fee_usd).toBeNull()
  })
  it('expires new rows whose deadline has passed, and leaves other statuses alone', async () => {
    const deps = memoryStore()
    await call(deps, 'get_scout_context', {})
    deps.opportunities.set('old-new', { id: 'old-new', fingerprint: 'a', title: 'a', status: 'new', deadline: '2026-12-10' })
    deps.opportunities.set('old-interested', { id: 'old-interested', fingerprint: 'b', title: 'b', status: 'interested', deadline: '2026-12-10' })
    deps.opportunities.set('future-new', { id: 'future-new', fingerprint: 'c', title: 'c', status: 'new', deadline: '2026-12-31' })
    await call(deps, 'save_opportunities', { run_id: 1, opportunities: [] })
    expect(deps.opportunities.get('old-new')!.status).toBe('expired')
    expect(deps.opportunities.get('old-interested')!.status).toBe('interested')
    expect(deps.opportunities.get('future-new')!.status).toBe('new')
  })
})

describe('open mics', () => {
  const freakTrain = (patch: Record<string, unknown> = {}) => ({
    title: 'Freak Train', venue_name: 'The Bug Theatre', city: 'Denver', state: 'CO', recurrence: 'monthly', weekday: 1, week_of_month: -1,
    start_time: '20:00', signup: 'List at 7 pm in person, first 12 get 5 minutes', source_url: 'https://www.bugtheatre.org/freak-train', ...patch,
  })

  it('gives the scout imported mics (one per mic, next date in Denver), its own mics and the watch list', async () => {
    const deps = memoryStore()
    deps.mics.set('m1', { id: 'm1', fingerprint: 'freak train|the bug theatre', title: 'Freak Train', venue_name: 'The Bug Theatre', source: 'manual', active: true, recurrence: 'monthly', weekday: 1, week_of_month: -1, on_date: null, start_time: '20:00:00' })
    const { payload } = await call(deps, 'get_scout_context', {})
    // 03:00Z on the 19th is the evening of the 18th in Denver.
    expect(payload.listed_open_mics).toEqual([
      { title: 'RISE & Shine Open Mic', venue: 'RISE Comedy', city: 'Denver', next_date: '2026-12-16' },
      { title: 'Cloudy Eyed Comedy Open Mic', venue: 'Spirit Hound Highlands', city: 'Denver', next_date: '2026-12-18' },
    ])
    expect(payload.known_mics).toEqual([{ title: 'Freak Train', venue: 'The Bug Theatre', schedule: 'Last Monday of the month, 8 pm', added_by: 'comedian', active: true }])
    expect(payload.watch_venues).toEqual([{ name: 'The Bug Theatre', url: 'https://www.bugtheatre.org/', notes: null }])
  })

  it('saves new mics as the scout, updates its own, and leaves the comedian\'s and switched-off ones alone', async () => {
    const deps = memoryStore()
    const { payload: context } = await call(deps, 'get_scout_context', {})
    const first = await call(deps, 'save_open_mics', { run_id: context.run_id, mics: [freakTrain()] })
    expect(first.payload).toMatchObject({ mics_saved: 1, mics_updated: 0, mics_skipped: 0, errors: [] })
    const [saved] = deps.mics.values()
    expect(saved).toMatchObject({ source: 'scout', scout_run_id: context.run_id, recurrence: 'monthly', weekday: 1, week_of_month: -1, on_date: null, start_time: '20:00' })

    const second = await call(deps, 'save_open_mics', { run_id: context.run_id, mics: [freakTrain({ title: 'FREAK TRAIN!', start_time: '20:30' })] })
    expect(second.payload).toMatchObject({ mics_saved: 0, mics_updated: 1 })
    expect(saved.start_time).toBe('20:30')

    saved.active = false
    const third = await call(deps, 'save_open_mics', { run_id: context.run_id, mics: [freakTrain()] })
    expect(third.payload).toMatchObject({ mics_saved: 0, mics_updated: 0, mics_skipped: 1 })
    expect(saved.active).toBe(false)

    deps.mics.set('m2', { id: 'm2', fingerprint: 'tag you re it|rise comedy', title: 'Tag, You\'re It!', venue_name: 'RISE Comedy', source: 'manual', active: true, recurrence: 'weekly', weekday: 0, week_of_month: null, on_date: null, start_time: '19:00' })
    const fourth = await call(deps, 'save_open_mics', { run_id: context.run_id, mics: [freakTrain({ title: 'Tag, You\'re It!', venue_name: 'RISE Comedy', recurrence: 'weekly', weekday: 0, week_of_month: undefined })] })
    expect(fourth.payload).toMatchObject({ mics_skipped: 1 })
    expect(deps.mics.get('m2')!.start_time).toBe('19:00')
  })

  it('reports bad mics and past one-offs without blocking the rest, and needs a known run', async () => {
    const deps = memoryStore()
    const { payload: context } = await call(deps, 'get_scout_context', {})
    const { payload } = await call(deps, 'save_open_mics', { run_id: context.run_id, mics: [
      freakTrain({ source_url: undefined }),
      freakTrain({ title: 'White Elephant Mic', recurrence: 'once', on_date: '2026-12-15', weekday: undefined, week_of_month: undefined }),
      freakTrain({ title: 'White Elephant Mic', recurrence: 'once', on_date: '2026-12-18', weekday: undefined, week_of_month: undefined }),
    ] })
    expect(payload.mics_saved).toBe(1)
    expect(payload.errors).toEqual([
      { item: 'mics[0]', message: 'source_url is required: the page that shows this mic' },
      { item: 'mics[1]', message: 'on_date 2026-12-15 has already passed' },
    ])
    const unknownRun = await call(deps, 'save_open_mics', { run_id: 999, mics: [freakTrain()] })
    expect(unknownRun.isError).toBe(true)
    expect(deps.calls.filter(entry => entry === 'insertMic')).toHaveLength(1)
  })

  it('adds watch venues once by name and rejects odd ones', async () => {
    const deps = memoryStore()
    const { payload: context } = await call(deps, 'get_scout_context', {})
    const { payload } = await call(deps, 'save_open_mics', { run_id: context.run_id, watch_venues: [
      { name: 'the bug theatre ', url: 'https://www.bugtheatre.org/' },
      { name: 'Spirit Hound Highlands', url: 'https://www.instagram.com/cloudyeyedcomedy/', notes: 'Cloudy Eyed runs one-off mics here' },
      { name: 'Spirit Hound Highlands' },
      { name: 'Bad link', url: 'javascript:alert(1)' },
    ] })
    expect(payload.watch_venues_added).toBe(1)
    expect(payload.errors).toEqual([{ item: 'watch_venues[3]', message: 'url must be a web address' }])
    expect(deps.watchVenues.map(venue => venue.name)).toEqual(['The Bug Theatre', 'Spirit Hound Highlands'])
    expect(deps.watchVenues[1]).toMatchObject({ source: 'scout', url: 'https://www.instagram.com/cloudyeyedcomedy/' })
  })
})
