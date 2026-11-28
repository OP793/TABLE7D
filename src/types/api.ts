// Front-end view of the backend contract. When the backend publishes
// src/types/database.ts (generated), these should be checked against it.

export type CitySlug = 'newcastle' | 'durham'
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
  area: string
  lat: number
  lng: number
  live_now: boolean
  days_since_confirmed: number
  featured: boolean
}

export interface StartCheckinResult {
  checkin_id: string
  code: string
  expires_at: string
}

/** Own row in the checkins table. */
export interface CheckinRow {
  id: string
  deal_id: string
  code: string
  expires_at: string
  redeemed_at: string | null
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
  area: string
  lat: number
  lng: number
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
}

export interface ExtractDealResult {
  venue_match: { id: string; name: string; area?: string } | null
  drafts: DealDraft[]
  /** Plain-English notes from extract-deal, e.g. "Offer 2 has no start time". */
  warnings?: string[]
}

/** A row in deals with status = 'draft' (admins only). */
export interface DraftDealRow extends DealDraft {
  id: string
  venue_id: string | null
  status: 'draft'
  poster_path: string | null
  source_text: string | null
  created_at: string
}

export interface NewVenue {
  name: string
  area: string
  lat: number
  lng: number
  city: CitySlug
}
