import type { ListingRow, SetKind } from './denverstandup.ts'

type ListingInsert = { [Column in keyof ListingRow]: ListingRow[Column] } & {
  first_seen_at?: string
  last_seen_at?: string
}

type StoredListingRow = Omit<ListingRow, 'source'> & {
  id: number
  source: string
  first_seen_at: string
  last_seen_at: string
}

type ListingImportRow = {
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

type ListingImportInsert = Partial<Omit<ListingImportRow, 'id'>>

export type ImportDatabase = {
  public: {
    Tables: {
      listings: {
        Row: StoredListingRow
        Insert: ListingInsert
        Update: Partial<Omit<StoredListingRow, 'id'>>
        Relationships: []
      }
      listing_imports: {
        Row: ListingImportRow
        Insert: ListingImportInsert
        Update: Partial<Omit<ListingImportRow, 'id'>>
        Relationships: []
      }
    }
    Views: {}
    Functions: {}
    Enums: { set_kind: SetKind }
    CompositeTypes: {}
  }
}
