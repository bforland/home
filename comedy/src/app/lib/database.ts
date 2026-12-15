import type { SetKind } from '../../../../supabase/functions/_shared/denverstandup'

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
  venue?: VenueRow | null
  listing?: Pick<ListingRow, 'title' | 'source_url'> | null
}
