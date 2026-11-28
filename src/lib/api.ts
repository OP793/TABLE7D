// Every backend call goes through this file. With VITE_USE_MOCKS=true the
// same interface is served by typed fixtures in ./mocks, so the UI never waits
// on the backend.

import type { RealtimeChannel, SupabaseClient, User } from '@supabase/supabase-js'
import type {
  AuthUser,
  CheckinRow,
  CitySlug,
  DealEventType,
  DealRow,
  DraftDealRow,
  ExtractDealInput,
  ExtractDealResult,
  NewVenue,
  Profile,
  RedeemResult,
  StartCheckinResult,
  Venue,
  VenueStatsRow,
} from '../types/api'
import {
  toDealRow,
  toDraftRow,
  toExtractResult,
  toProfile,
  toStatsRow,
  venueSlug,
  type DraftRowFromDb,
  type ExtractResponse,
  type ListingRow,
  type StatsRow,
} from './backendMap'
import { CONFIG_ERROR, SUPABASE_ANON_KEY, SUPABASE_URL, USE_MOCKS } from './config'
import { addDays, localDate, nightOf } from './format'
import { mockApi } from './mocks'
import { getAgeAnswer, getCachedDeals, markViewed, setCachedDeals } from './storage'

export interface Api {
  dealsTonight(city: CitySlug): Promise<DealRow[]>
  dealsForNight(city: CitySlug, night: string): Promise<DealRow[]>
  logDealEvent(dealId: string, type: DealEventType): Promise<void>
  confirm18(): Promise<void>
  confirmDeal(dealId: string, stillOn: boolean): Promise<void>
  startCheckin(dealId: string): Promise<StartCheckinResult>
  getCheckin(checkinId: string): Promise<CheckinRow | null>
  /** Calls onChange with the latest row (Realtime + polling). Returns unsubscribe. */
  watchCheckin(checkinId: string, onChange: (row: CheckinRow) => void): () => void
  redeemCheckin(venueId: string, code: string): Promise<RedeemResult>
  venueStats(venueId: string, from: string, to: string): Promise<VenueStatsRow[]>
  /** Calls onInsert for each new checkin_events row. Returns unsubscribe. */
  watchVenueCheckins(venueId: string, onInsert: () => void, onStatus?: (live: boolean) => void): () => void
  listVenues(city?: CitySlug): Promise<Venue[]>
  createVenue(venue: NewVenue): Promise<Venue>
  myVenues(): Promise<Venue[]>
  uploadPoster(image: Blob): Promise<string>
  extractDeal(input: ExtractDealInput): Promise<ExtractDealResult>
  listDrafts(): Promise<DraftDealRow[]>
  posterUrl(path: string): Promise<string | null>
  approveDeal(dealId: string, override: boolean): Promise<void>
  rejectDeal(dealId: string, reason: string): Promise<void>
  getUser(): Promise<AuthUser | null>
  onAuthChange(callback: (user: AuthUser | null) => void): () => void
  signInAnonymously(): Promise<AuthUser>
  signInWithPassword(email: string, password: string): Promise<AuthUser>
  signUp(email: string, password: string): Promise<AuthUser>
  signOut(): Promise<void>
  getProfile(): Promise<Profile | null>
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export function errorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return "You're offline. Check your connection and try again."
  }
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Something went wrong. Please try again.'
}

function fail(error: { message?: string } | null | undefined, fallback: string): never {
  throw new Error(error?.message || fallback)
}

// ---------------------------------------------------------------------------
// Live implementation (Supabase)
// ---------------------------------------------------------------------------

let clientPromise: Promise<SupabaseClient> | null = null

/** The Supabase client, loaded on first use so it doesn't block the first paint. */
function sb(): Promise<SupabaseClient> {
  if (USE_MOCKS || CONFIG_ERROR) return Promise.reject(new Error(CONFIG_ERROR ?? 'Supabase is not configured.'))
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    }),
  )
  return clientPromise
}

function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) return null
  return { id: user.id, email: user.email ?? null, isAnonymous: Boolean(user.is_anonymous) }
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await sb()).rpc(name, args)
  if (error) fail(error, `Request failed (${name}).`)
  return data as T
}

function uniqueTopic(base: string): string {
  return `${base}:${Math.random().toString(36).slice(2, 8)}`
}

/** Subscribe to a Realtime channel once the client has loaded. Returns unsubscribe. */
function subscribeLater(build: (client: SupabaseClient) => RealtimeChannel): () => void {
  let stopped = false
  let stop: (() => void) | null = null
  sb().then(
    (client) => {
      if (stopped) return
      const channel = build(client)
      stop = () => void client.removeChannel(channel)
    },
    () => {},
  )
  return () => {
    stopped = true
    stop?.()
  }
}

/** Bucket-relative key: accepts 'posters/uid/x.jpg' or 'uid/x.jpg'. */
function posterKey(path: string): string {
  return path.replace(/^posters\//, '')
}

function normaliseRedeem(data: unknown): string {
  const row = Array.isArray(data) ? data[0] : data
  if (typeof row === 'string') return row
  if (row && typeof row === 'object') {
    const obj = row as Record<string, unknown>
    const title = obj.deal_title ?? obj.title ?? obj.redeem_checkin
    if (typeof title === 'string') return title
  }
  return 'Deal'
}

const liveApi: Api = {
  // Listings come back with `deal_id`; map to the front end's `id`.
  dealsTonight: (city) =>
    rpc<ListingRow[]>('deals_tonight', { p_city: city }).then((rows) => (rows ?? []).map(toDealRow)),

  dealsForNight: (city, night) =>
    rpc<ListingRow[]>('deals_for_night', { p_city: city, p_night: night }).then((rows) => (rows ?? []).map(toDealRow)),

  logDealEvent: async (dealId, type) => {
    await rpc('log_deal_event', { p_deal_id: dealId, p_type: type })
  },

  confirm18: async () => {
    await rpc('confirm_18')
  },

  confirmDeal: async (dealId, stillOn) => {
    await rpc('confirm_deal', { p_deal_id: dealId, p_still_on: stillOn })
  },

  startCheckin: async (dealId) => {
    const data = await rpc<StartCheckinResult | StartCheckinResult[]>('start_checkin', { p_deal_id: dealId })
    const row = Array.isArray(data) ? data[0] : data
    if (!row?.checkin_id || !row.code) throw new Error('Could not create a code. Please try again.')
    return row
  },

  getCheckin: async (checkinId) => {
    const { data, error } = await (await sb()).from('checkins').select('*').eq('id', checkinId).maybeSingle()
    if (error) fail(error, 'Could not check your code.')
    return (data as CheckinRow | null) ?? null
  },

  watchCheckin: (checkinId, onChange) => {
    const unsubscribe = subscribeLater((client) =>
      client
        .channel(uniqueTopic(`checkin:${checkinId}`))
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'checkins', filter: `id=eq.${checkinId}` },
          (payload) => onChange(payload.new as CheckinRow),
        )
        .subscribe(),
    )
    // Polling fallback every 3s, in case Realtime is slow or not enabled.
    const timer = window.setInterval(() => {
      liveApi.getCheckin(checkinId).then((row) => row && onChange(row), () => {})
    }, 3000)
    return () => {
      window.clearInterval(timer)
      unsubscribe()
    }
  },

  redeemCheckin: async (venueId, code) => {
    const { data, error } = await (await sb()).rpc('redeem_checkin', { p_venue_id: venueId, p_code: code })
    if (error) return { ok: false, message: error.message || "That code didn't work." }
    return { ok: true, dealTitle: normaliseRedeem(data) }
  },

  // venue_stats returns `night_date` and `redeemed`.
  venueStats: (venueId, from, to) =>
    rpc<StatsRow[]>('venue_stats', { p_venue_id: venueId, p_from: from, p_to: to }).then((rows) =>
      (rows ?? []).map(toStatsRow),
    ),

  watchVenueCheckins: (venueId, onInsert, onStatus) =>
    subscribeLater((client) =>
      client
        .channel(uniqueTopic(`venue:${venueId}`))
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'checkin_events', filter: `venue_id=eq.${venueId}` },
          () => onInsert(),
        )
        .subscribe((status) => onStatus?.(status === 'SUBSCRIBED')),
    ),

  // Venues belong to a city through `city_id` (the city slug, e.g. 'newcastle').
  listVenues: async (city) => {
    let query = (await sb()).from('venues').select('*').order('name')
    if (city) query = query.eq('city_id', city)
    const { data, error } = await query
    if (error) fail(error, 'Could not load venues.')
    return (data ?? []) as Venue[]
  },

  // Inserts need `city_id` and a `slug`.
  createVenue: async ({ city, ...venue }) => {
    const { data, error } = await (await sb())
      .from('venues')
      .insert({ ...venue, city_id: city, slug: venueSlug(venue.name) })
      .select()
      .single()
    if (error) fail(error, 'Could not create the venue.')
    return data as Venue
  },

  myVenues: async () => {
    // TODO(contract): confirm how staff are linked to venues. Assumes a
    // venue_staff(user_id, venue_id) table; admins fall back to all venues.
    const user = await liveApi.getUser()
    if (!user) return []
    const { data, error } = await (await sb())
      .from('venue_staff')
      .select('venue:venues(*)')
      .eq('user_id', user.id)
    if (!error && data && data.length > 0) {
      return data.map((r) => (r as unknown as { venue: Venue }).venue).filter(Boolean)
    }
    const profile = await liveApi.getProfile()
    if (profile?.role === 'admin') return liveApi.listVenues()
    if (error) fail(error, 'Could not load your venues.')
    return []
  },

  uploadPoster: async (image) => {
    const user = await liveApi.getUser()
    if (!user) throw new Error('Please try again: you are not signed in.')
    const key = `${user.id}/${Date.now()}.jpg`
    const { error } = await (await sb()).storage.from('posters').upload(key, image, {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (error) fail(error, 'Upload failed.')
    return key
  },

  extractDeal: async (input) => {
    const { data, error } = await (await sb()).functions.invoke('extract-deal', { body: input })
    if (error) {
      let message = error.message
      const context = (error as { context?: unknown }).context
      if (context instanceof Response) {
        const body = await context.json().catch(() => null)
        if (body?.error) message = String(body.error)
      }
      throw new Error(message || 'Could not read that deal.')
    }
    // venue_match comes back as { venue_id, venue_name, similarity }.
    return toExtractResult(data as ExtractResponse | null)
  },

  listDrafts: async () => {
    const { data, error } = await (await sb())
      .from('deals')
      .select('*')
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
    if (error) fail(error, 'Could not load the review queue.')
    // The poster is `source_image_path`; drafts keep no source text or confidence.
    return ((data ?? []) as DraftRowFromDb[]).map(toDraftRow)
  },

  posterUrl: async (path) => {
    const { data, error } = await (await sb()).storage.from('posters').createSignedUrl(posterKey(path), 60 * 60)
    if (error) return null
    return data?.signedUrl ?? null
  },

  approveDeal: async (dealId, override) => {
    await rpc('approve_deal', { p_deal_id: dealId, p_override: override })
  },

  rejectDeal: async (dealId, reason) => {
    await rpc('reject_deal', { p_deal_id: dealId, p_reason: reason })
  },

  getUser: async () => {
    const { data } = await (await sb()).auth.getSession()
    return toAuthUser(data.session?.user)
  },

  onAuthChange: (callback) => {
    let stopped = false
    let stop: (() => void) | null = null
    sb().then(
      (client) => {
        if (stopped) return
        const { data } = client.auth.onAuthStateChange((_event, session) => callback(toAuthUser(session?.user)))
        stop = () => data.subscription.unsubscribe()
      },
      () => {},
    )
    return () => {
      stopped = true
      stop?.()
    }
  },

  signInAnonymously: async () => {
    const { data, error } = await (await sb()).auth.signInAnonymously()
    if (error || !data.user) fail(error, 'Could not start a session.')
    return toAuthUser(data.user)!
  },

  signInWithPassword: async (email, password) => {
    const { data, error } = await (await sb()).auth.signInWithPassword({ email, password })
    if (error || !data.user) fail(error, 'Could not sign in.')
    return toAuthUser(data.user)!
  },

  signUp: async (email, password) => {
    const { data, error } = await (await sb()).auth.signUp({ email, password })
    if (error) fail(error, 'Could not create your account.')
    // With email confirmation on, there is no session until the link is clicked.
    if (!data.session || !data.user) throw new Error('Check your email to confirm your account, then log in.')
    return toAuthUser(data.user)!
  },

  signOut: async () => {
    const { error } = await (await sb()).auth.signOut()
    if (error) fail(error, 'Could not sign out.')
  },

  getProfile: async () => {
    const user = await liveApi.getUser()
    if (!user) return null
    const { data, error } = await (await sb())
      .from('profiles')
      .select('id, role, confirmed_18_at')
      .eq('id', user.id)
      .maybeSingle()
    if (error) fail(error, 'Could not load your profile.')
    // The database calls staff `venue_staff`; the front end calls them `staff`.
    return data ? toProfile(data as { id: string; role: string; confirmed_18_at: string | null }) : null
  },
}

export const api: Api = USE_MOCKS ? mockApi : liveApi

// ---------------------------------------------------------------------------
// Higher-level helpers used by the screens
// ---------------------------------------------------------------------------

export interface DealsResult {
  deals: DealRow[]
  /** True when the network failed and these came from the last saved response. */
  offline: boolean
  savedAt?: string
}

async function withCache(key: string, load: () => Promise<DealRow[]>): Promise<DealsResult> {
  try {
    const deals = await load()
    setCachedDeals(key, deals)
    rememberDeals(deals)
    return { deals, offline: false }
  } catch (error) {
    const cached = getCachedDeals(key)
    if (cached) {
      rememberDeals(cached.deals)
      return { deals: cached.deals, offline: true, savedAt: cached.savedAt }
    }
    throw error
  }
}

export function getDealsTonight(city: CitySlug): Promise<DealsResult> {
  return withCache(`tonight:${city}`, () => api.dealsTonight(city))
}

export function getDealsForNight(city: CitySlug, night: string): Promise<DealsResult> {
  return withCache(`night:${city}:${night}`, () => api.dealsForNight(city, night))
}

/** Last-seen copy of every deal, so the deal page opens instantly. */
const dealMemory = new Map<string, DealRow>()

function rememberDeals(deals: DealRow[]): void {
  for (const deal of deals) dealMemory.set(deal.id, deal)
}

export function peekDeal(id: string): DealRow | undefined {
  return dealMemory.get(id) ?? findCached(id)
}

function findCached(id: string): DealRow | undefined {
  const keys = ['tonight:newcastle', 'tonight:durham']
  for (const key of keys) {
    const hit = getCachedDeals(key)?.deals.find((d) => d.id === id)
    if (hit) return hit
  }
  return undefined
}

/**
 * Fetch one deal. There is no single-deal RPC in the contract, so this checks
 * tonight's deals and then the coming week for the given city.
 */
export async function getDeal(id: string, city: CitySlug): Promise<DealRow | null> {
  const tonight = await getDealsTonight(city)
  const hit = tonight.deals.find((d) => d.id === id)
  if (hit) return hit
  const start = nightOf()
  for (let i = 0; i < 7; i++) {
    const night = localDate(addDays(start, i))
    const result = await getDealsForNight(city, night)
    const found = result.deals.find((d) => d.id === id)
    if (found) return found
  }
  return null
}

let studentReady: Promise<AuthUser> | null = null
let confirmedFor: string | null = null

/** Sign in anonymously the first time a student acts, then confirm 18+. */
export function ensureStudent(): Promise<AuthUser> {
  studentReady ??= (async () => {
    const user = (await api.getUser()) ?? (await api.signInAnonymously())
    if (confirmedFor !== user.id && getAgeAnswer() === 'yes') {
      const profile = await api.getProfile().catch(() => null)
      if (!profile?.confirmed_18_at) await api.confirm18()
      confirmedFor = user.id
    }
    return user
  })().finally(() => {
    studentReady = null
  })
  return studentReady
}

/**
 * Log one 'view' per deal per session. Never blocks or throws, and does not
 * force a sign-in just for browsing (relies on log_deal_event allowing the
 * anon role for views; if it doesn't, the call fails silently).
 */
export function logView(dealId: string): void {
  if (!markViewed(dealId)) return
  api.logDealEvent(dealId, 'view').catch(() => {})
}

export async function logSave(dealId: string): Promise<void> {
  await ensureStudent()
  await api.logDealEvent(dealId, 'save')
}

export async function confirmDeal(dealId: string, stillOn: boolean): Promise<void> {
  await ensureStudent()
  await api.confirmDeal(dealId, stillOn)
}

export async function startCheckin(dealId: string): Promise<StartCheckinResult> {
  await ensureStudent()
  return api.startCheckin(dealId)
}
