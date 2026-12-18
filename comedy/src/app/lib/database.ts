import type { SetKind } from '../../../../supabase/functions/_shared/denverstandup'
import type { MicRecurrence } from '../../../../supabase/functions/_shared/micSchedule'

export type { SetKind }

export interface ListingRow {
  id: number
  source: string
  source_occurrence_id: string
  source_series_id: string | null
  source_series_slug: string | null
  source_venue_id: string | null
  title: string
  kind: SetKind
  starts_at: string
  venue_name: string | null
  address: string | null
  city: string | null
  state: string | null
  postal_code: string | null
  organization: string | null
  source_url: string | null
  latitude: number | null
  longitude: number | null
  first_seen_at: string
  last_seen_at: string
}

export interface ListingImportRow {
  id: number
  source: string
  started_at: string
  finished_at: string | null
  status: 'running' | 'succeeded' | 'failed'
  tags_seen: number | null
  listings_parsed: number | null
  listings_upserted: number | null
  skipped_count: number | null
  error: string | null
}

export interface VenueRow {
  id: string
  owner_id: string
  name: string
  address: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
  source: string | null
  source_venue_id: string | null
  notes: string | null
  created_at: string
}

export interface SetRow {
  id: string
  owner_id: string
  venue_id: string | null
  listing_id: number | null
  kind: SetKind
  performed_at: string
  slot_minutes: number | null
  stage_minutes: number | null
  rating: number | null
  crowd_size: number | null
  notes: string | null
  recorder_share_url: string | null
  audio_path: string | null
  transcript: string | null
  is_public: boolean
  ticket_url: string | null
  created_at: string
  updated_at: string
  bits_split_hash?: string | null
  bits_split_at?: string | null
  bits_split_error?: string | null
  transcript_words?: [number, number, number, number][] | null
  segment_breaks?: number[]
  transcribe_status?: 'running' | 'failed' | null
  transcribe_error?: string | null
  transcribed_at?: string | null
  venue?: VenueRow | null
  listing?: Pick<ListingRow, 'title' | 'source_url'> | null
}

export type MaterialRating = 'clean' | 'mostly_clean' | 'dirty'
export type OpportunityType = 'festival' | 'contest' | 'recurring_show' | 'producer' | 'showcase' | 'booking' | 'college' | 'branded_open_call' | 'other'
export type ContactMethod = 'email' | 'instagram' | 'form' | 'website' | 'facebook' | 'phone' | 'in_person' | 'other'
export type OpportunityStatus = 'new' | 'interested' | 'dismissed' | 'applied' | 'accepted' | 'rejected' | 'expired'
export type SubmissionResult = 'pending' | 'accepted' | 'rejected' | 'no_response'

export interface ComedianProfileRow {
  owner_id: string
  home_city: string
  travel_radius_miles: number | null
  willing_to_fly: boolean
  blackout_dates: string[]
  material_rating: MaterialRating
  ready_set_minutes: number[]
  credits: string | null
  bio_50: string | null
  bio_150: string | null
  bio_300: string | null
  years_performing: number | null
  notes_for_scout: string | null
  updated_at: string
}

export interface TapeRow {
  id: string
  title: string
  url: string
  minutes: number | null
  is_clean: boolean
  is_unedited: boolean
  recorded_on: string | null
  notes: string | null
  created_at: string
}

export interface GoalRow {
  id: string
  year: number
  text: string
  position: number
  done_at: string | null
  created_at: string
  updated_at: string
}

export interface OpportunityRow {
  id: string
  fingerprint: string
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
  fit_score: number | null
  fit_reasons: string[]
  recommended_tape_id: string | null
  missing_assets: string[]
  calendar_conflict: boolean
  draft_kind: 'pitch_email' | 'application_cheat_sheet' | null
  draft: string | null
  contact_name: string | null
  contact_role: string | null
  contact_method: ContactMethod | null
  contact_detail: string | null
  how_to_get_booked: string | null
  recurrence: string | null
  status: OpportunityStatus
  dismiss_reason: string | null
  created_at: string
  updated_at: string
  recommended_tape?: Pick<TapeRow, 'id' | 'title' | 'url'> | null
  submissions?: SubmissionRow[]
}

export interface SubmissionRow {
  id: string
  opportunity_id: string
  submitted_on: string
  tape_id: string | null
  fee_paid_usd: number | null
  result: SubmissionResult
  result_notes: string | null
  created_at: string
}

export interface ScoutRunRow {
  id: number
  started_at: string
  finished_at: string | null
  session_id: string | null
  saved_count: number
  updated_count: number
  skipped_count: number
  summary: string | null
}

export interface MicSeriesRow {
  id: string
  owner_id: string
  source: 'manual' | 'scout'
  title: string
  venue_name: string
  address: string | null
  city: string | null
  state: string | null
  recurrence: MicRecurrence
  weekday: number | null
  week_of_month: number | null
  on_date: string | null
  start_time: string
  signup: string | null
  source_url: string | null
  notes: string | null
  active: boolean
  scout_run_id: number | null
  fingerprint: string
  created_at: string
  updated_at: string
}

export interface MicWatchVenueRow {
  id: string
  owner_id: string
  source: 'manual' | 'scout'
  name: string
  url: string | null
  notes: string | null
  created_at: string
}
