// Maps the backend's row shapes (src/types/database.ts, docs/api.md) onto the front end's types,
// so pages never see the difference. Pure functions with type-only imports, so they can be
// tested on their own.

import type { Database } from '../types/database'
import type {
  CrawlStop,
  DealCategory,
  DealRow,
  DraftDealRow,
  ExtractDealResult,
  PlannedCrawl,
  Profile,
  Role,
  Society,
  SocietyEvent,
  VenueStatsRow,
} from '../types/api'

type Public = Database['public']
export type ListingFromDb = Public['CompositeTypes']['deal_listing']
export type EventFromDb = Public['Functions']['upcoming_events']['Returns'][number]
export type CrawlFromDb = Public['Tables']['pub_crawls']['Row']
export type SocietyFromDb = Public['Tables']['societies']['Row']

// 1. Listings: deals_tonight / deals_for_night return `deal_id` (not `id`). The composite type
//    marks every field nullable, so fill safe defaults rather than trusting the shape.
export type ListingRow = Partial<Omit<DealRow, 'id'>> & { deal_id: string | null; venue_slug?: string | null }

const CATEGORIES: DealCategory[] = ['drinks', 'food', 'entry', 'other']

export function toDealRow(row: ListingRow | ListingFromDb): DealRow {
  const r = row as ListingFromDb
  return {
    id: r.deal_id ?? '',
    venue_id: r.venue_id ?? '',
    title: r.title ?? 'Deal',
    description: r.description ?? null,
    category: CATEGORIES.includes(r.category as DealCategory) ? (r.category as DealCategory) : 'other',
    price_pence: r.price_pence ?? null,
    items: r.items ?? [],
    days_of_week: r.days_of_week ?? [],
    start_time: r.start_time ?? '00:00:00',
    end_time: r.end_time ?? null,
    valid_from: r.valid_from ?? '',
    valid_until: r.valid_until ?? null,
    last_confirmed_at: r.last_confirmed_at ?? '',
    venue_name: r.venue_name ?? 'Venue',
    area: r.area ?? '',
    lat: typeof r.lat === 'number' ? r.lat : null,
    lng: typeof r.lng === 'number' ? r.lng : null,
    live_now: Boolean(r.live_now),
    days_since_confirmed: r.days_since_confirmed ?? 0,
    featured: Boolean(r.featured),
  }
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
  new_venue?: { name: string; area: string | null } | null
  drafts?: ExtractDealResult['drafts']
  warnings?: string[]
}

export function toExtractResult(raw: ExtractResponse | null | undefined): ExtractDealResult {
  const match = raw?.venue_match ?? null
  return {
    venue_match: match ? { id: match.venue_id, name: match.venue_name } : null,
    new_venue: raw?.new_venue ?? null,
    drafts: raw?.drafts ?? [],
    warnings: raw?.warnings ?? [],
  }
}

// 4. Drafts: the poster is `source_image_path`; there is no `source_text` or `confidence`.
export type DraftRowFromDb = Omit<
  DraftDealRow,
  'poster_path' | 'source_text' | 'confidence' | 'compliance_flags' | 'venue_request'
> & {
  venue_request?: { name: string; area: string | null; lat: number; lng: number } | null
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
    venue_request: row.venue_request
      ? { ...row.venue_request, area: row.venue_request.area ?? undefined }
      : null,
    compliance_flags: row.compliance_flags ?? [],
    confidence: row.confidence ?? null,
  }
}

/** Plain-English labels for the backend's compliance flag codes (docs/api.md). */
export const FLAG_LABELS: Record<string, string> = {
  unlimited_alcohol_fixed_price: 'Unlimited alcohol for a fixed price ("bottomless", "all you can drink")',
  drinking_game_or_speed_drinking: 'Drinking games or speed drinking',
  reward_for_drinking_within_24h: 'Rewards for drinking a set amount within 24 hours',
  glamorises_drunkenness: 'Glamorises being drunk, or links drink with social or sexual success',
  discriminatory: 'Different prices or entry by sex, gender or another protected characteristic',
  not_fixed_price: 'No single clear price ("from £2", "20% off", "happy hour prices")',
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

// Societies, events and crawls ----------------------------------------------------------------

export function toSociety(row: Pick<SocietyFromDb, 'id' | 'name' | 'slug' | 'university' | 'description' | 'verified'>): Society {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    university: row.university ?? null,
    description: row.description ?? null,
    verified: Boolean(row.verified),
  }
}

export function toSocietyEvent(row: EventFromDb): SocietyEvent {
  // The generator types these columns as non-null, but most are optional on the event.
  const r = row as { [K in keyof EventFromDb]: EventFromDb[K] | null }
  return {
    event_id: r.event_id ?? '',
    society_id: r.society_id ?? '',
    society_name: r.society_name ?? 'Society',
    society_slug: r.society_slug ?? '',
    society_verified: Boolean(r.society_verified),
    title: r.title ?? 'Event',
    description: r.description ?? null,
    starts_at: r.starts_at ?? '',
    ends_at: r.ends_at ?? null,
    status: r.status === 'cancelled' ? 'cancelled' : 'scheduled',
    venue_id: r.venue_id ?? null,
    venue_name: r.venue_name ?? null,
    area: r.area ?? null,
    meeting_point: r.meeting_point ?? null,
    ticket_url: r.ticket_url ?? null,
    crawl_id: r.crawl_id ?? null,
  }
}

export function toPlannedCrawl(row: Partial<CrawlFromDb> & { id: string }): PlannedCrawl {
  const stops = Array.isArray(row.stops) ? (row.stops as unknown as CrawlStop[]) : []
  return {
    id: row.id,
    title: row.title ?? 'Pub crawl',
    summary: row.summary ?? null,
    night_date: row.night_date ?? '',
    generated_by: row.generated_by === 'ai' ? 'ai' : 'fallback',
    is_public: Boolean(row.is_public),
    stops: stops.map((s, i) => ({ ...s, order: s.order ?? i + 1, note: s.note ?? null })),
    safety_tips: row.safety_tips ?? [],
    created_at: row.created_at ?? '',
  }
}
