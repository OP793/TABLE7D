// Front-end view of the backend contract. The backend's generated types are in
// src/types/database.ts; src/lib/backendMap.ts maps its rows onto these.

export type CitySlug = 'newcastle' | 'durham' | 'brighton' | 'liverpool' | 'colchester'
export type DealCategory = 'drinks' | 'food' | 'entry' | 'other'
export type DealEventType = 'view' | 'save'
export type Role = 'student' | 'staff' | 'admin'

/** Row returned by deals_tonight / deals_for_night. */
export interface DealRow {
  id: string
  venue_id: string
  title: string
  description: string | null
  category: DealCategory
  price_pence: number | null
  items: string[]
  /** ISO weekdays, 1 = Monday … 7 = Sunday */
  days_of_week: number[]
  /** 'HH:MM' or 'HH:MM:SS' */
  start_time: string
  /** null = runs late; end < start = runs past midnight */
  end_time: string | null
  valid_from: string
  valid_until: string | null
  last_confirmed_at: string
  venue_name: string
  /** '' when the venue has no area set. */
  area: string
  /** null when the venue has no coordinates yet (it is then left off maps). */
  lat: number | null
  lng: number | null
  live_now: boolean
  days_since_confirmed: number
  featured: boolean
}

export interface StartCheckinResult {
  checkin_id: string
  code: string
  expires_at: string
  /** Returned by the backend's start_checkin (not by the demo data). */
  deal_title?: string
  venue_name?: string
}

/** Own row in the checkins table. */
export interface CheckinRow {
  id: string
  deal_id: string
  code: string
  expires_at: string
  redeemed_at: string | null
  /** Backend status; the demo data only sets redeemed_at. */
  status?: 'pending' | 'redeemed' | 'expired'
  created_at?: string
}

export type RedeemResult =
  | { ok: true; dealTitle: string }
  | { ok: false; message: string }

export interface VenueStatsRow {
  /** 'YYYY-MM-DD' */
  night: string
  views: number
  saves: number
  checkins: number
}

export interface Venue {
  id: string
  name: string
  /** '' when not set. */
  area: string
  lat: number | null
  lng: number | null
  city?: string | null
  city_id?: string | null
}

export interface Profile {
  id: string
  role: Role
  confirmed_18_at: string | null
}

export interface AuthUser {
  id: string
  email: string | null
  isAnonymous: boolean
}

export type ComplianceFlag = string | { code?: string; message?: string; severity?: string }

/** One draft from the extract-deal function. */
export interface DealDraft {
  title: string
  description?: string | null
  category: DealCategory
  price_pence: number | null
  items?: string[]
  days_of_week: number[]
  start_time: string | null
  end_time: string | null
  valid_from?: string | null
  valid_until?: string | null
  compliance_flags: ComplianceFlag[]
  /** 0–1 from extract-deal; null when unknown (saved drafts don't keep it). */
  confidence: number | null
}

export interface ExtractDealInput {
  city_id: string
  image_path?: string
  post_text?: string
  venue_id?: string
  /** A venue we don't have yet. It is created when an admin approves the deal. */
  new_venue?: NewVenueRequest
}

/** A student's new venue, sent with their deal. */
export interface NewVenueRequest {
  name: string
  area?: string
  /** Optional: an admin places the pin if the student didn't. */
  lat?: number
  lng?: number
}

/** A pending new venue on a draft, as admins see it in the review queue. */
export interface VenueRequest {
  id: string
  city_id: string
  name: string
  area: string | null
  lat: number | null
  lng: number | null
}

export interface ExtractDealResult {
  venue_match: { id: string; name: string; area?: string } | null
  /** Set when the deal came with a new venue, which waits for an admin's approval. */
  new_venue?: { name: string; area: string | null } | null
  /** The saved drafts. `id` is set by the backend, so an admin can approve them straight away. */
  drafts: (DealDraft & { id?: string })[]
  /** Plain-English notes from extract-deal, e.g. "Offer 2 has no start time". */
  warnings?: string[]
}

/** Usage numbers for the admin Stats tab (backend: admin_stats). Days are London dates. */
export interface AdminStats {
  days: number
  totals: {
    /** Students and guests; admins and venue staff aren't counted. */
    people: number
    guests: number
    new_today: number
    new_7d: number
    active_7d: number
    views: number
    views_7d: number
    checkins: number
    redeemed: number
    scans: number
    crawls: number
    live_deals: number
  }
  daily: { day: string; new_people: number; active_people: number; views: number; checkins: number; scans: number; crawls: number }[]
  top_deals: { deal_id: string; title: string; venue: string; city: string; views: number; checkins: number }[]
  cities: { city: string; views_7d: number }[]
}

/** A row in deals with status = 'draft' (admins only). */
export interface DraftDealRow extends DealDraft {
  id: string
  venue_id: string | null
  /** The new venue the student asked for, if the draft has no venue yet. */
  venue_request: VenueRequest | null
  status: 'draft'
  poster_path: string | null
  source_text: string | null
  created_at: string
}

/** The days (ISO, Monday = 1) and times (HH:MM) a draft runs. */
export type DraftWhen = Pick<DealDraft, 'days_of_week' | 'start_time' | 'end_time'>

export interface NewVenue {
  name: string
  area: string
  lat: number
  lng: number
  city: CitySlug
}

// ---------------------------------------------------------------------------
// Societies and events (backend: register_society, upcoming_events, society_events)
// ---------------------------------------------------------------------------

export interface SocietyEvent {
  event_id: string
  society_id: string
  society_name: string
  society_slug: string
  society_verified: boolean
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  status: 'scheduled' | 'cancelled'
  venue_id: string | null
  venue_name: string | null
  area: string | null
  meeting_point: string | null
  ticket_url: string | null
  crawl_id: string | null
}

export interface Society {
  id: string
  name: string
  slug: string
  university: string | null
  description: string | null
  verified: boolean
}

export interface MySociety extends Society {
  role: 'owner' | 'committee'
}

export interface NewSociety {
  city: CitySlug
  name: string
  university?: string
  description?: string
  instagram?: string
  website?: string
}

export interface NewSocietyEvent {
  society_id: string
  title: string
  description?: string
  /** ISO timestamp. */
  starts_at: string
  ends_at?: string
  venue_id?: string
  meeting_point?: string
  ticket_url?: string
  crawl_id?: string
}

// ---------------------------------------------------------------------------
// Pub crawls (backend: plan-crawl edge function, pub_crawls table)
// ---------------------------------------------------------------------------

export interface CrawlStop {
  order: number
  venue_id: string
  venue_name: string
  area: string | null
  lat: number | null
  lng: number | null
  deal_id: string
  deal_title: string
  category: DealCategory
  price_pence: number | null
  /** Local "HH:MM". */
  arrive: string
  leave: string
  /** From the previous stop. */
  walk_minutes: number
  note: string | null
}

export interface PlannedCrawl {
  id: string
  title: string
  summary: string | null
  night_date: string
  generated_by: 'ai' | 'fallback'
  is_public: boolean
  stops: CrawlStop[]
  safety_tips: string[]
  created_at: string
}

export interface PlanCrawlInput {
  city_id: CitySlug
  /** 'YYYY-MM-DD', default tonight. */
  night?: string
  /** 'HH:MM', default 20:00. */
  start_time?: string
  /** 2 to 5, default 4. */
  stops?: number
  area?: string
  budget_pence?: number
  include_food?: boolean
  vibe?: string
}

export interface PlanCrawlResult {
  crawl: PlannedCrawl
  estimated_spend_pence: number
  warnings: string[]
}
