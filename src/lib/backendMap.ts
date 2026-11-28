// Maps the backend's row shapes (docs/api.md, src/types/database.ts on the
// backend branches) onto the front end's types, so pages never see the
// difference. Pure functions with type-only imports, so they can be tested
// on their own.

import type { DealRow, DraftDealRow, ExtractDealResult, Profile, Role, VenueStatsRow } from '../types/api'

// 1. Listings: deals_tonight / deals_for_night return `deal_id`, not `id`.
export type ListingRow = Omit<DealRow, 'id'> & { deal_id: string; venue_slug?: string }

export function toDealRow(row: ListingRow): DealRow {
  const { deal_id, ...rest } = row
  return { ...rest, id: deal_id }
}

// 2. venue_stats returns `night_date` and `redeemed`.
export interface StatsRow {
  night_date: string
  views: number
  saves: number
  redeemed: number
}

export function toStatsRow(row: StatsRow): VenueStatsRow {
  return { night: row.night_date, views: row.views, saves: row.saves, checkins: row.redeemed }
}

// 3. extract-deal's venue_match is { venue_id, venue_name, similarity }.
export interface ExtractResponse {
  venue_match?: { venue_id: string; venue_name: string; similarity?: number } | null
  drafts?: ExtractDealResult['drafts']
  warnings?: string[]
}

export function toExtractResult(raw: ExtractResponse | null | undefined): ExtractDealResult {
  const match = raw?.venue_match ?? null
  return {
    venue_match: match ? { id: match.venue_id, name: match.venue_name } : null,
    drafts: raw?.drafts ?? [],
    warnings: raw?.warnings ?? [],
  }
}

// 4. Drafts: the poster is `source_image_path`; there is no `source_text` or `confidence`.
export type DraftRowFromDb = Omit<DraftDealRow, 'poster_path' | 'source_text' | 'confidence' | 'compliance_flags'> & {
  source_image_path: string | null
  compliance_flags: string[] | null
  confidence?: number | null
}

export function toDraftRow(row: DraftRowFromDb): DraftDealRow {
  const { source_image_path, ...rest } = row
  return {
    ...rest,
    poster_path: source_image_path,
    source_text: null,
    compliance_flags: row.compliance_flags ?? [],
    confidence: row.confidence ?? null,
  }
}

// 5. The staff role is `venue_staff` in the database.
export function toRole(role: string): Role {
  if (role === 'venue_staff' || role === 'staff') return 'staff'
  if (role === 'admin') return 'admin'
  return 'student'
}

export function toProfile(row: { id: string; role: string; confirmed_18_at: string | null }): Profile {
  return { id: row.id, role: toRole(row.role), confirmed_18_at: row.confirmed_18_at }
}

// 6. Venues need a `slug` (and `city_id`) on insert.
export function venueSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
