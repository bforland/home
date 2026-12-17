// Strict validation for save_opportunities. The JSON schema below is what the agent sees;
// validateOpportunity enforces the same rules again in code.
export const OPPORTUNITY_TYPES = ['festival', 'contest', 'recurring_show', 'producer', 'showcase', 'booking', 'college', 'branded_open_call', 'other'] as const
export const CONTACT_METHODS = ['email', 'instagram', 'form', 'website', 'facebook', 'phone', 'in_person', 'other'] as const
export type ContactMethod = typeof CONTACT_METHODS[number]
export const DRAFT_KINDS = ['pitch_email', 'application_cheat_sheet'] as const
export type OpportunityType = typeof OPPORTUNITY_TYPES[number]
export type DraftKind = typeof DRAFT_KINDS[number]

export const MAX_OPPORTUNITIES_PER_CALL = 25

export interface OpportunityInput {
  title: string
  organizer: string | null
  type: OpportunityType
  location: string | null
  distance_miles: number | null
  event_start: string | null
  event_end: string | null
  deadline: string | null
  deadlines: { label: string; date: string }[]
  fee_usd: number | null
  tape_requirements: { minutes?: number; clean?: boolean; max_age_months?: number; unedited?: boolean } | null
  eligibility: string | null
  submission_url: string | null
  source_urls: string[]
  fit_score: number
  fit_reasons: string[]
  recommended_tape_id: string | null
  missing_assets: string[]
  calendar_conflict: boolean
  draft_kind: DraftKind
  draft: string
  contact_name: string | null
  contact_role: string | null
  contact_method: ContactMethod | null
  contact_detail: string | null
  how_to_get_booked: string | null
  recurrence: string | null
}

const dateSchema = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'ISO date, YYYY-MM-DD' }
const httpsUrlSchema = { type: 'string', pattern: '^https://', maxLength: 2000 }

export const opportunityJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'type', 'fit_score', 'fit_reasons', 'draft_kind', 'draft'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 200 },
    organizer: { type: 'string', maxLength: 200 },
    type: {
      type: 'string', enum: OPPORTUNITY_TYPES,
      description: 'festival: multi-day festival. contest: competition. recurring_show: an ongoing indie show (weekly, monthly...) with a booked lineup. producer: a person or company producing several shows. showcase: one-off or industry showcase. booking: a club or theater that books comics. college: college circuit. branded_open_call: a brand or network open call.',
    },
    location: { type: 'string', maxLength: 200, description: 'The place itself, e.g. "Boulder, CO"' },
    distance_miles: { type: 'number', minimum: 0, maximum: 20000, description: "Driving distance in miles from the comedian's home city (0 for the city itself). Leave out for online opportunities." },
    event_start: dateSchema,
    event_end: dateSchema,
    deadline: { ...dateSchema, description: 'Soonest still-open deadline, ISO date' },
    deadlines: {
      type: 'array', maxItems: 10,
      items: { type: 'object', additionalProperties: false, required: ['label', 'date'], properties: { label: { type: 'string', maxLength: 100 }, date: dateSchema } },
    },
    fee_usd: { type: 'number', minimum: 0, maximum: 10000 },
    tape_requirements: {
      type: 'object', additionalProperties: false,
      properties: { minutes: { type: 'number', minimum: 0, maximum: 120 }, clean: { type: 'boolean' }, max_age_months: { type: 'number', minimum: 0, maximum: 240 }, unedited: { type: 'boolean' } },
    },
    eligibility: { type: 'string', maxLength: 1000 },
    submission_url: { ...httpsUrlSchema, description: 'Official page where one applies. Required unless source_urls is given.' },
    source_urls: { type: 'array', maxItems: 8, items: httpsUrlSchema },
    fit_score: { type: 'integer', minimum: 0, maximum: 100 },
    fit_reasons: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', minLength: 1, maxLength: 300 } },
    recommended_tape_id: { type: 'string', description: 'id of a tape from get_scout_context' },
    missing_assets: { type: 'array', maxItems: 8, items: { type: 'string', minLength: 1, maxLength: 200 } },
    calendar_conflict: { type: 'boolean' },
    draft_kind: { type: 'string', enum: DRAFT_KINDS },
    draft: { type: 'string', minLength: 1, maxLength: 6000 },
    contact_name: { type: 'string', maxLength: 200, description: 'Best person to reach: the producer, host or booker' },
    contact_role: { type: 'string', maxLength: 200, description: 'e.g. "Producer and host", "Talent buyer"' },
    contact_method: { type: 'string', enum: CONTACT_METHODS, description: 'How to reach them' },
    contact_detail: { type: 'string', maxLength: 300, description: 'Email address, @handle or URL for that method, exactly as published' },
    how_to_get_booked: { type: 'string', maxLength: 1000, description: 'What the show says (or what you found) about getting booked, e.g. "DM a 5-min clip", "Hosts book from their mic"' },
    recurrence: { type: 'string', maxLength: 200, description: 'For recurring shows: when it runs, e.g. "Every 2nd Thursday, 8 pm"' },
  },
} as const

export const saveOpportunitiesInputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['run_id', 'opportunities'],
  properties: {
    run_id: { type: 'integer', description: 'run_id returned by get_scout_context' },
    opportunities: { type: 'array', maxItems: MAX_OPPORTUNITIES_PER_CALL, items: opportunityJsonSchema },
    summary: { type: 'string', maxLength: 1000, description: '2-4 sentence summary of this run' },
  },
} as const

type Result<T> = { ok: true; value: T } | { ok: false; message: string }
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message })
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function rejectUnknownKeys(record: Record<string, unknown>, allowed: readonly string[], where: string): string | null {
  const unknown = Object.keys(record).filter(key => !allowed.includes(key))
  return unknown.length ? `${where}: unknown key(s) ${unknown.join(', ')}` : null
}

function text(value: unknown, field: string, max: number, required = false): Result<string | null> {
  if (value === undefined || value === null) return required ? fail(`${field} is required`) : { ok: true, value: null }
  if (typeof value !== 'string') return fail(`${field} must be a string`)
  const trimmed = value.trim()
  if (!trimmed) return required ? fail(`${field} must not be empty`) : { ok: true, value: null }
  if (trimmed.length > max) return fail(`${field} must be at most ${max} characters`)
  return { ok: true, value: trimmed }
}

function httpsUrl(value: unknown, field: string): Result<string> {
  if (typeof value !== 'string') return fail(`${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length > 2000) return fail(`${field} is too long`)
  let parsed: URL
  try { parsed = new URL(trimmed) } catch { return fail(`${field} must be a valid URL`) }
  if (parsed.protocol !== 'https:') return fail(`${field} must be an https URL`)
  return { ok: true, value: trimmed }
}

function optionalDate(value: unknown, field: string): Result<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null }
  return isIsoDate(value) ? { ok: true, value } : fail(`${field} must be an ISO date (YYYY-MM-DD)`)
}

function stringList(value: unknown, field: string, maxItems: number, maxLength: number, minItems = 0): Result<string[]> {
  if (value === undefined || value === null) return minItems ? fail(`${field} is required`) : { ok: true, value: [] }
  if (!Array.isArray(value)) return fail(`${field} must be an array`)
  if (value.length < minItems || value.length > maxItems) return fail(`${field} must have ${minItems}-${maxItems} entries`)
  const items: string[] = []
  for (const entry of value) {
    const parsed = text(entry, `${field} entry`, maxLength, true)
    if (!parsed.ok) return parsed
    items.push(parsed.value as string)
  }
  return { ok: true, value: items }
}

const OPPORTUNITY_KEYS = Object.keys(opportunityJsonSchema.properties)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function validateOpportunity(raw: unknown): Result<OpportunityInput> {
  if (!isRecord(raw)) return fail('opportunity must be an object')
  const unknownKeys = rejectUnknownKeys(raw, OPPORTUNITY_KEYS, 'opportunity')
  if (unknownKeys) return fail(unknownKeys)

  const title = text(raw.title, 'title', 200, true); if (!title.ok) return title
  const organizer = text(raw.organizer, 'organizer', 200); if (!organizer.ok) return organizer
  if (typeof raw.type !== 'string' || !(OPPORTUNITY_TYPES as readonly string[]).includes(raw.type)) return fail(`type must be one of ${OPPORTUNITY_TYPES.join(', ')}`)
  const location = text(raw.location, 'location', 200); if (!location.ok) return location
  const eventStart = optionalDate(raw.event_start, 'event_start'); if (!eventStart.ok) return eventStart
  const eventEnd = optionalDate(raw.event_end, 'event_end'); if (!eventEnd.ok) return eventEnd
  const deadline = optionalDate(raw.deadline, 'deadline'); if (!deadline.ok) return deadline

  const deadlines: { label: string; date: string }[] = []
  if (raw.deadlines !== undefined && raw.deadlines !== null) {
    if (!Array.isArray(raw.deadlines) || raw.deadlines.length > 10) return fail('deadlines must be an array of at most 10 entries')
    for (const entry of raw.deadlines) {
      if (!isRecord(entry)) return fail('deadlines entries must be objects')
      const unknown = rejectUnknownKeys(entry, ['label', 'date'], 'deadlines entry')
      if (unknown) return fail(unknown)
      const label = text(entry.label, 'deadlines label', 100, true); if (!label.ok) return label
      if (!isIsoDate(entry.date)) return fail('deadlines date must be an ISO date (YYYY-MM-DD)')
      deadlines.push({ label: label.value as string, date: entry.date })
    }
  }

  let feeUsd: number | null = null
  if (raw.fee_usd !== undefined && raw.fee_usd !== null) {
    if (typeof raw.fee_usd !== 'number' || !Number.isFinite(raw.fee_usd) || raw.fee_usd < 0 || raw.fee_usd > 10000) return fail('fee_usd must be a number between 0 and 10000')
    feeUsd = raw.fee_usd
  }

  let distanceMiles: number | null = null
  if (raw.distance_miles !== undefined && raw.distance_miles !== null) {
    if (typeof raw.distance_miles !== 'number' || !Number.isFinite(raw.distance_miles) || raw.distance_miles < 0 || raw.distance_miles > 20000) return fail('distance_miles must be a number of miles between 0 and 20000')
    distanceMiles = Math.round(raw.distance_miles * 10) / 10 // the column keeps one decimal
  }

  let tapeRequirements: OpportunityInput['tape_requirements'] = null
  if (raw.tape_requirements !== undefined && raw.tape_requirements !== null) {
    const requirements = raw.tape_requirements
    if (!isRecord(requirements)) return fail('tape_requirements must be an object')
    const unknown = rejectUnknownKeys(requirements, ['minutes', 'clean', 'max_age_months', 'unedited'], 'tape_requirements')
    if (unknown) return fail(unknown)
    tapeRequirements = {}
    for (const [key, max] of [['minutes', 120], ['max_age_months', 240]] as const) {
      const value = requirements[key]
      if (value === undefined) continue
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) return fail(`tape_requirements.${key} must be a number between 0 and ${max}`)
      tapeRequirements[key] = value
    }
    for (const key of ['clean', 'unedited'] as const) {
      const value = requirements[key]
      if (value === undefined) continue
      if (typeof value !== 'boolean') return fail(`tape_requirements.${key} must be a boolean`)
      tapeRequirements[key] = value
    }
  }

  const eligibility = text(raw.eligibility, 'eligibility', 1000); if (!eligibility.ok) return eligibility
  let submissionUrl: string | null = null
  if (raw.submission_url !== undefined && raw.submission_url !== null) {
    const parsed = httpsUrl(raw.submission_url, 'submission_url'); if (!parsed.ok) return parsed
    submissionUrl = parsed.value
  }
  const sourceUrls: string[] = []
  if (raw.source_urls !== undefined && raw.source_urls !== null) {
    if (!Array.isArray(raw.source_urls) || raw.source_urls.length > 8) return fail('source_urls must be an array of at most 8 URLs')
    for (const entry of raw.source_urls) {
      const parsed = httpsUrl(entry, 'source_urls entry'); if (!parsed.ok) return parsed
      sourceUrls.push(parsed.value)
    }
  }
  if (!submissionUrl && sourceUrls.length === 0) return fail('submission_url or at least one source_urls entry is required')

  if (typeof raw.fit_score !== 'number' || !Number.isInteger(raw.fit_score) || raw.fit_score < 0 || raw.fit_score > 100) return fail('fit_score must be an integer from 0 to 100')
  const fitReasons = stringList(raw.fit_reasons, 'fit_reasons', 3, 300, 1); if (!fitReasons.ok) return fitReasons
  let recommendedTapeId: string | null = null
  if (raw.recommended_tape_id !== undefined && raw.recommended_tape_id !== null) {
    if (typeof raw.recommended_tape_id !== 'string' || !UUID.test(raw.recommended_tape_id)) return fail('recommended_tape_id must be a tape id from get_scout_context')
    recommendedTapeId = raw.recommended_tape_id.toLowerCase()
  }
  const missingAssets = stringList(raw.missing_assets, 'missing_assets', 8, 200); if (!missingAssets.ok) return missingAssets
  if (raw.calendar_conflict !== undefined && typeof raw.calendar_conflict !== 'boolean') return fail('calendar_conflict must be a boolean')
  if (typeof raw.draft_kind !== 'string' || !(DRAFT_KINDS as readonly string[]).includes(raw.draft_kind)) return fail(`draft_kind must be one of ${DRAFT_KINDS.join(', ')}`)
  const draft = text(raw.draft, 'draft', 6000, true); if (!draft.ok) return draft
  const contactName = text(raw.contact_name, 'contact_name', 200); if (!contactName.ok) return contactName
  const contactRole = text(raw.contact_role, 'contact_role', 200); if (!contactRole.ok) return contactRole
  if (raw.contact_method !== undefined && raw.contact_method !== null && (typeof raw.contact_method !== 'string' || !(CONTACT_METHODS as readonly string[]).includes(raw.contact_method))) return fail(`contact_method must be one of ${CONTACT_METHODS.join(', ')}`)
  const contactDetail = text(raw.contact_detail, 'contact_detail', 300); if (!contactDetail.ok) return contactDetail
  const howToGetBooked = text(raw.how_to_get_booked, 'how_to_get_booked', 1000); if (!howToGetBooked.ok) return howToGetBooked
  const recurrence = text(raw.recurrence, 'recurrence', 200); if (!recurrence.ok) return recurrence

  return {
    ok: true,
    value: {
      title: title.value as string, organizer: organizer.value, type: raw.type as OpportunityType, location: location.value, distance_miles: distanceMiles,
      event_start: eventStart.value, event_end: eventEnd.value, deadline: deadline.value, deadlines,
      fee_usd: feeUsd, tape_requirements: tapeRequirements, eligibility: eligibility.value,
      submission_url: submissionUrl, source_urls: sourceUrls, fit_score: raw.fit_score,
      fit_reasons: fitReasons.value, recommended_tape_id: recommendedTapeId, missing_assets: missingAssets.value,
      calendar_conflict: raw.calendar_conflict === true, draft_kind: raw.draft_kind as DraftKind, draft: draft.value as string,
      contact_name: contactName.value, contact_role: contactRole.value, contact_method: (raw.contact_method ?? null) as ContactMethod | null,
      contact_detail: contactDetail.value, how_to_get_booked: howToGetBooked.value, recurrence: recurrence.value,
    },
  }
}

export interface SaveOpportunitiesInput {
  run_id: number
  opportunities: unknown[]
  summary: string | null
}

export function validateSaveInput(raw: unknown): Result<SaveOpportunitiesInput> {
  if (!isRecord(raw)) return fail('arguments must be an object')
  const unknownKeys = rejectUnknownKeys(raw, ['run_id', 'opportunities', 'summary'], 'arguments')
  if (unknownKeys) return fail(unknownKeys)
  if (typeof raw.run_id !== 'number' || !Number.isInteger(raw.run_id) || raw.run_id < 1) return fail('run_id must be the integer returned by get_scout_context')
  if (!Array.isArray(raw.opportunities)) return fail('opportunities must be an array')
  if (raw.opportunities.length > MAX_OPPORTUNITIES_PER_CALL) return fail(`at most ${MAX_OPPORTUNITIES_PER_CALL} opportunities per call`)
  const summary = text(raw.summary, 'summary', 1000); if (!summary.ok) return summary
  return { ok: true, value: { run_id: raw.run_id, opportunities: raw.opportunities, summary: summary.value } }
}
