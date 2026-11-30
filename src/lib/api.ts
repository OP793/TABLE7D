// Every backend call goes through this file. With VITE_USE_MOCKS=true the same interface is
// served by typed fixtures in ./mocks; otherwise it talks to the Supabase backend (hosted, or the
// local one from `npm run backend:local`) through a client typed with the backend's generated
// types (src/types/database.ts), so a wrong table, column or RPC argument fails the build.

import type { RealtimeChannel, SupabaseClient, User } from '@supabase/supabase-js'
import type { Database } from '../types/database'
import type {
  AdminStats,
  AuthUser,
  CheckinRow,
  CitySlug,
  DealEventType,
  DealRow,
  DraftDealRow,
  DraftWhen,
  ExtractDealInput,
  ExtractDealResult,
  MySociety,
  NewSociety,
  NewSocietyEvent,
  NewVenue,
  PlanCrawlInput,
  PlanCrawlResult,
  PlannedCrawl,
  Profile,
  RedeemResult,
  Society,
  SocietyEvent,
  StartCheckinResult,
  Venue,
  VenueStatsRow,
} from '../types/api'
import {
  toDealRow,
  toDraftRow,
  toExtractResult,
  toPlannedCrawl,
  toProfile,
  toSociety,
  toSocietyEvent,
  toStatsRow,
  venueSlug,
  type DraftRowFromDb,
  type ExtractResponse,
} from './backendMap'
import { CONFIG_ERROR, SUPABASE_ANON_KEY, SUPABASE_URL, USE_MOCKS } from './config'
import { addDays, localDate, nightOf } from './format'
import { mockApi } from './mocks'
import { getAgeAnswer, getCachedDeals, markViewed, setCachedDeals } from './storage'
import { CITY_LIST } from './cities'

export interface Api {
  dealsTonight(city: CitySlug): Promise<DealRow[]>
  dealsForNight(city: CitySlug, night: string): Promise<DealRow[]>
  logDealEvent(dealId: string, type: DealEventType): Promise<void>
  confirm18(): Promise<void>
  confirmDeal(dealId: string, stillOn: boolean): Promise<void>
  startCheckin(dealId: string): Promise<StartCheckinResult>
  getCheckin(checkinId: string): Promise<CheckinRow | null>
  /** Calls onChange with the latest row (polls every 3 s). Returns unsubscribe. */
  watchCheckin(checkinId: string, onChange: (row: CheckinRow) => void): () => void
  redeemCheckin(venueId: string, code: string): Promise<RedeemResult>
  venueStats(venueId: string, from: string, to: string): Promise<VenueStatsRow[]>
  /** Calls onInsert for each new checkin_events row (Realtime). Returns unsubscribe. */
  watchVenueCheckins(venueId: string, onInsert: () => void, onStatus?: (live: boolean) => void): () => void
  listVenues(city?: CitySlug): Promise<Venue[]>
  createVenue(venue: NewVenue): Promise<Venue>
  myVenues(): Promise<Venue[]>
  uploadPoster(image: Blob): Promise<string>
  extractDeal(input: ExtractDealInput): Promise<ExtractDealResult>
  listDrafts(): Promise<DraftDealRow[]>
  /** Admins: attach a venue to a draft before approving it. */
  setDraftVenue(dealId: string, venueId: string): Promise<void>
  /** Admins: set a draft's days and times when the poster didn't give them. */
  setDraftWhen(dealId: string, when: DraftWhen): Promise<void>
  /** Admins: fix a new venue's name or area, or place its pin, before approving. */
  updateVenueRequest(id: string, changes: { name: string; area: string | null; lat: number | null; lng: number | null }): Promise<void>
  posterUrl(path: string): Promise<string | null>
  approveDeal(dealId: string, override: boolean): Promise<void>
  rejectDeal(dealId: string, reason: string): Promise<void>
  /** Admins: usage numbers for the last `days` days. */
  adminStats(days: number): Promise<AdminStats>
  societyEvents(city: CitySlug): Promise<SocietyEvent[]>
  registerSociety(society: NewSociety): Promise<Society>
  mySocieties(): Promise<MySociety[]>
  postSocietyEvent(event: NewSocietyEvent): Promise<void>
  planCrawl(input: PlanCrawlInput): Promise<PlanCrawlResult>
  /** Make a planned crawl public so its link works for anyone. */
  shareCrawl(crawlId: string): Promise<void>
  getCrawl(crawlId: string): Promise<PlannedCrawl | null>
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

/** Backend messages are short and lower-case ("this deal is not on tonight"); tidy them for people. */
function sentence(message: string): string {
  const m = message.trim()
  if (!m) return m
  const first = m[0].toUpperCase() + m.slice(1)
  return /[.!?)]$/.test(first) ? first : `${first}.`
}

/** Plain-English versions of errors people can actually hit. */
function friendly(message: string): string {
  if (/anonymous sign-?ins are disabled/i.test(message)) {
    return 'Guest sign-in is turned off on the server. Ask the team to turn on anonymous sign-ins.'
  }
  if (/invalid login credentials/i.test(message)) return "That email and password don't match an account."
  if (/user already registered/i.test(message)) return 'There is already an account with this email. Log in instead.'
  if (/email not confirmed/i.test(message)) return 'Confirm your email first: check your inbox for the link.'
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "Couldn't reach the server. Check your connection and try again."
  return sentence(message)
}

export function errorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return "You're offline. Check your connection and try again."
  }
  if (error instanceof Error && error.message) return friendly(error.message)
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return friendly(error.message)
  }
  return 'Something went wrong. Please try again.'
}

class BackendError extends Error {
  code: string | undefined
  status: number | undefined
  constructor(message: string, code?: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

function fail(error: { message?: string; code?: string; status?: number } | null | undefined, fallback: string): never {
  throw new BackendError(friendly(error?.message || fallback), error?.code, error?.status)
}

/** The message from an edge function's error response ({ error: "…" }), if there is one. */
async function functionError(error: unknown, fallback: string): Promise<never> {
  let message = (error as { message?: string })?.message ?? fallback
  let status: number | undefined
  const context = (error as { context?: unknown }).context
  if (context instanceof Response) {
    status = context.status
    const body = await context.json().catch(() => null)
    if (body?.error) message = String(body.error)
  }
  throw new BackendError(friendly(message || fallback), undefined, status)
}

// ---------------------------------------------------------------------------
// Live implementation (Supabase)
// ---------------------------------------------------------------------------

type Client = SupabaseClient<Database>
type Fns = Database['public']['Functions']
let clientPromise: Promise<Client> | null = null

/** The Supabase client, loaded on first use so it doesn't block the first paint. */
function sb(): Promise<Client> {
  if (USE_MOCKS || CONFIG_ERROR) return Promise.reject(new Error(CONFIG_ERROR ?? 'Supabase is not configured.'))
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    }),
  )
  return clientPromise
}

function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) return null
  return { id: user.id, email: user.email ?? null, isAnonymous: Boolean(user.is_anonymous) }
}

/** Typed RPC call: the name and arguments are checked against the backend's generated types. */
async function rpc<N extends keyof Fns>(name: N, ...args: Fns[N]['Args'] extends never ? [] : [Fns[N]['Args']]): Promise<Fns[N]['Returns']> {
  const client = await sb()
  const call = client.rpc as unknown as (fn: string, params?: object) => PromiseLike<{
    data: unknown
    error: { message: string; code?: string } | null
    status: number
  }>
  const { data, error, status } = await call.call(client, name as string, args[0] as object | undefined)
  if (error) fail({ ...error, status }, `Request failed (${String(name)}).`)
  return data as Fns[N]['Returns']
}

function uniqueTopic(base: string): string {
  return `${base}:${Math.random().toString(36).slice(2, 8)}`
}

/** Subscribe to a Realtime channel once the client has loaded. Returns unsubscribe. */
function subscribeLater(build: (client: Client) => RealtimeChannel): () => void {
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

type VenueFromDb = Database['public']['Tables']['venues']['Row']

function toVenue(row: Pick<VenueFromDb, 'id' | 'name' | 'area' | 'lat' | 'lng' | 'city_id'>): Venue {
  return { id: row.id, name: row.name, area: row.area ?? '', lat: row.lat, lng: row.lng, city: row.city_id, city_id: row.city_id }
}

const VENUE_COLUMNS = 'id, name, area, lat, lng, city_id'

async function currentUserId(): Promise<string> {
  const user = await liveApi.getUser()
  if (!user) throw new BackendError('Sign in first.', 'PT401', 401)
  return user.id
}

const liveApi: Api = {
  // Listings come back with `deal_id` and nullable fields; toDealRow fills safe defaults.
  dealsTonight: (city) => rpc('deals_tonight', { p_city: city }).then((rows) => (rows ?? []).map(toDealRow)),

  dealsForNight: (city, night) =>
    rpc('deals_for_night', { p_city: city, p_night: night }).then((rows) => (rows ?? []).map(toDealRow)),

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
    const rows = await rpc('start_checkin', { p_deal_id: dealId })
    const row = Array.isArray(rows) ? rows[0] : (rows as unknown as StartCheckinResult | null)
    if (!row?.checkin_id || !row.code) throw new BackendError('Could not create a code. Please try again.')
    return {
      checkin_id: row.checkin_id,
      code: row.code,
      expires_at: row.expires_at,
      deal_title: row.deal_title ?? undefined,
      venue_name: row.venue_name ?? undefined,
    }
  },

  getCheckin: async (checkinId) => {
    const { data, error } = await (await sb())
      .from('checkins')
      .select('id, deal_id, code, status, expires_at, redeemed_at, created_at')
      .eq('id', checkinId)
      .maybeSingle()
    if (error) fail(error, 'Could not check your code.')
    return data ?? null
  },

  // check-ins aren't streamed over Realtime (only checkin_events is), so poll the student's own row.
  watchCheckin: (checkinId, onChange) => {
    const timer = window.setInterval(() => {
      liveApi.getCheckin(checkinId).then((row) => row && onChange(row), () => {})
    }, 3000)
    return () => window.clearInterval(timer)
  },

  redeemCheckin: async (venueId, code) => {
    const { data, error } = await (await sb()).rpc('redeem_checkin', { p_venue_id: venueId, p_code: code })
    if (error) return { ok: false, message: friendly(error.message || "That code didn't work.") }
    return { ok: true, dealTitle: typeof data === 'string' && data ? data : 'Deal' }
  },

  // venue_stats returns `night_date` and `redeemed`.
  venueStats: (venueId, from, to) =>
    rpc('venue_stats', { p_venue_id: venueId, p_from: from, p_to: to }).then((rows) => (rows ?? []).map(toStatsRow)),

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
    let query = (await sb()).from('venues').select(VENUE_COLUMNS).order('name')
    if (city) query = query.eq('city_id', city)
    const { data, error } = await query
    if (error) fail(error, 'Could not load venues.')
    return (data ?? []).map(toVenue)
  },

  // Inserts need `city_id` and a `slug`.
  createVenue: async ({ city, name, area, lat, lng }) => {
    const { data, error } = await (await sb())
      .from('venues')
      .insert({ city_id: city, name, slug: venueSlug(name), area: area || null, lat, lng })
      .select(VENUE_COLUMNS)
      .single()
    if (error?.code === '23505') throw new BackendError(`There is already a venue called ${name} in this city.`, error.code)
    if (error) fail(error, 'Could not create the venue.')
    return toVenue(data)
  },

  // Staff → venues via venue_staff (two plain queries rather than an embed). Admins see every venue.
  myVenues: async () => {
    const userId = await currentUserId()
    const profile = await liveApi.getProfile()
    if (profile?.role === 'admin') return liveApi.listVenues()
    const client = await sb()
    const { data: links, error } = await client.from('venue_staff').select('venue_id').eq('user_id', userId)
    if (error) fail(error, 'Could not load your venues.')
    const ids = (links ?? []).map((l) => l.venue_id)
    if (ids.length === 0) return []
    const { data, error: e2 } = await client.from('venues').select(VENUE_COLUMNS).in('id', ids).order('name')
    if (e2) fail(e2, 'Could not load your venues.')
    return (data ?? []).map(toVenue)
  },

  uploadPoster: async (image) => {
    const userId = await currentUserId()
    const key = `${userId}/${Date.now()}.jpg`
    const { error } = await (await sb()).storage.from('posters').upload(key, image, {
      contentType: 'image/jpeg',
      upsert: false,
    })
    if (error) fail(error, 'Upload failed.')
    return key
  },

  extractDeal: async (input) => {
    const { data, error } = await (await sb()).functions.invoke('extract-deal', { body: input })
    if (error) return functionError(error, 'Could not read that deal.')
    // venue_match comes back as { venue_id, venue_name, similarity }.
    return toExtractResult(data as ExtractResponse | null)
  },

  listDrafts: async () => {
    const { data, error } = await (await sb())
      .from('deals')
      .select('*, venue_request:venue_requests(id, city_id, name, area, lat, lng)')
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
    if (error) fail(error, 'Could not load the review queue.')
    // The poster is `source_image_path`; drafts keep no source text or confidence.
    return ((data ?? []) as unknown as DraftRowFromDb[]).map(toDraftRow)
  },

  setDraftVenue: async (dealId, venueId) => {
    const { data, error } = await (await sb()).from('deals').update({ venue_id: venueId }).eq('id', dealId).select('id')
    if (error) fail(error, 'Could not set the venue.')
    if (!data?.length) throw new BackendError('Could not set the venue: only admins can edit drafts.')
  },

  setDraftWhen: async (dealId, when) => {
    const { data, error } = await (await sb()).from('deals').update(when).eq('id', dealId).select('id')
    if (error) fail(error, 'Could not save the days and times.')
    if (!data?.length) throw new BackendError('Could not save the days and times: only admins can edit drafts.')
  },

  updateVenueRequest: async (id, changes) => {
    const { data, error } = await (await sb()).from('venue_requests').update(changes).eq('id', id).select('id')
    if (error) fail(error, 'Could not save the venue.')
    if (!data?.length) throw new BackendError('Could not save the venue: it may already have been added.')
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

  adminStats: async (days) => (await rpc('admin_stats', { p_days: days })) as unknown as AdminStats,

  societyEvents: async (city) => (await rpc('upcoming_events', { p_city: city })).map(toSocietyEvent),

  registerSociety: async ({ city, name, university, description, instagram, website }) => {
    const row = await rpc('register_society', {
      p_city: city,
      p_name: name,
      p_university: university || undefined,
      p_description: description || undefined,
      p_instagram: instagram ? instagram.replace(/^@/, '') : undefined,
      p_website: website || undefined,
    })
    return toSociety(row as unknown as Database['public']['Tables']['societies']['Row'])
  },

  mySocieties: async () => {
    const userId = await currentUserId()
    const client = await sb()
    const { data: links, error } = await client.from('society_members').select('society_id, role').eq('user_id', userId)
    if (error) fail(error, 'Could not load your societies.')
    if (!links?.length) return []
    const { data, error: e2 } = await client
      .from('societies')
      .select('id, name, slug, university, description, verified')
      .in('id', links.map((l) => l.society_id))
      .order('name')
    if (e2) fail(e2, 'Could not load your societies.')
    const roles = new Map(links.map((l) => [l.society_id, l.role]))
    return (data ?? []).map((s) => ({ ...toSociety(s), role: roles.get(s.id) ?? 'committee' }))
  },

  postSocietyEvent: async (event) => {
    const { error } = await (await sb()).from('society_events').insert({
      society_id: event.society_id,
      title: event.title,
      description: event.description || null,
      starts_at: event.starts_at,
      ends_at: event.ends_at || null,
      venue_id: event.venue_id || null,
      meeting_point: event.meeting_point || null,
      ticket_url: event.ticket_url || null,
      crawl_id: event.crawl_id || null,
    })
    if (error) fail(error, 'Could not post the event.')
  },

  planCrawl: async (input) => {
    const { data, error } = await (await sb()).functions.invoke('plan-crawl', { body: input })
    if (error) return functionError(error, 'Could not plan a crawl.')
    const body = data as { crawl: Parameters<typeof toPlannedCrawl>[0]; estimated_spend_pence?: number; warnings?: string[] }
    return {
      crawl: toPlannedCrawl(body.crawl),
      estimated_spend_pence: body.estimated_spend_pence ?? 0,
      warnings: body.warnings ?? [],
    }
  },

  shareCrawl: async (crawlId) => {
    const { data, error } = await (await sb()).from('pub_crawls').update({ is_public: true }).eq('id', crawlId).select('id')
    if (error) fail(error, 'Could not share the crawl.')
    if (!data?.length) throw new BackendError('Could not share the crawl: only the person who planned it can share it.')
  },

  getCrawl: async (crawlId) => {
    const { data, error } = await (await sb()).from('pub_crawls').select('*').eq('id', crawlId).maybeSingle()
    if (error) fail(error, 'Could not load the crawl.')
    return data ? toPlannedCrawl(data) : null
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
    if (!data.session || !data.user) throw new BackendError('Check your email to confirm your account, then log in.')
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
    return data ? toProfile(data) : null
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

/** Every deal seen so far this session (for finding a deal's other offers at the same time). */
export function knownDeals(): Iterable<DealRow> {
  return dealMemory.values()
}

export function peekDeal(id: string): DealRow | undefined {
  return dealMemory.get(id) ?? findCached(id)
}

function findCached(id: string): DealRow | undefined {
  const keys = CITY_LIST.map((c) => `tonight:${c.slug}`)
  for (const key of keys) {
    const hit = getCachedDeals(key)?.deals.find((d) => d.id === id)
    if (hit) return hit
  }
  return undefined
}

/**
 * Fetch one deal. There is no single-deal RPC, so this checks tonight's deals and then the
 * coming week for the given city (see the backend issue asking for deal_by_id).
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

/** Sign in anonymously the first time a student acts, then confirm 18+ (backend: confirm_18). */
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
 * Log one 'view' per deal per session. Never blocks or throws, and doesn't force a sign-in just
 * for browsing (log_deal_event is open to everyone).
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

/** Plan a crawl with the backend planner (signed in + 18+). */
export async function planCrawl(input: PlanCrawlInput): Promise<PlanCrawlResult> {
  await ensureStudent()
  return api.planCrawl(input)
}

/** Upload a poster photo and have extract-deal read it into draft deals (signed in as a guest is fine). */
export async function submitPoster(image: Blob, input: Omit<ExtractDealInput, 'image_path'>): Promise<ExtractDealResult> {
  await ensureStudent()
  const path = await api.uploadPoster(image)
  return api.extractDeal({ ...input, image_path: path })
}

/** Have extract-deal read pasted post text into draft deals. */
export async function submitPostText(input: ExtractDealInput): Promise<ExtractDealResult> {
  await ensureStudent()
  return api.extractDeal(input)
}

/** Register a society (any signed-in user, anonymous is fine). */
export async function registerSociety(society: NewSociety): Promise<Society> {
  await ensureStudent()
  return api.registerSociety(society)
}
