// Typed fixtures that behave like the backend contract, used when
// VITE_USE_MOCKS=true. State lives in localStorage and changes are broadcast
// through storage events, so two tabs act like two devices: start a code in
// one tab, redeem it in the other, and both update live.
//
// Venues and deals here are fictional.

import type {
  AuthUser,
  CheckinRow,
  CitySlug,
  DealCategory,
  DealDraft,
  DealRow,
  DraftDealRow,
  ExtractDealResult,
  CrawlStop,
  MySociety,
  PlannedCrawl,
  Profile,
  Role,
  Society,
  SocietyEvent,
  Venue,
  VenueStatsRow,
} from '../types/api'
import type { Api } from './api'
import { addDays, isoDay, localDate, minutesOf, nightOf, parseLocalDate } from './format'
import { rawLocal } from './storage'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const SEED_VENUES: Venue[] = [
  { id: 'v-lamp', name: 'The Lamp & Ladder', area: 'City Centre', lat: 54.9707, lng: -1.6142, city: 'newcastle' },
  { id: 'v-ouse', name: 'Ouseburn Social', area: 'Ouseburn', lat: 54.9741, lng: -1.5893, city: 'newcastle' },
  { id: 'v-quay', name: 'Tyne Steps', area: 'Quayside', lat: 54.9692, lng: -1.6032, city: 'newcastle' },
  { id: 'v-osb', name: 'Osborne Arms', area: 'Jesmond', lat: 54.9878, lng: -1.6003, city: 'newcastle' },
  { id: 'v-hay', name: 'Haymarket Tap', area: 'Haymarket', lat: 54.9779, lng: -1.6138, city: 'newcastle' },
  { id: 'v-copper', name: 'The Copper Kettle', area: 'Heaton', lat: 54.9795, lng: -1.5758, city: 'newcastle' },
  { id: 'v-bridge', name: 'Low Bridge Bar', area: 'Quayside', lat: 54.9684, lng: -1.6072, city: 'newcastle' },
  { id: 'v-cellar', name: 'Cellar 22', area: 'City Centre', lat: 54.9725, lng: -1.6170, city: 'newcastle' },
  { id: 'v-market', name: 'Market Cross Inn', area: 'Market Place', lat: 54.7766, lng: -1.5755, city: 'durham' },
  { id: 'v-viaduct', name: 'The Viaduct', area: 'Viaduct', lat: 54.7795, lng: -1.5826, city: 'durham' },
  { id: 'v-elvet', name: 'Elvet Boathouse', area: 'Elvet', lat: 54.7737, lng: -1.5688, city: 'durham' },
  { id: 'v-claypath', name: 'Claypath Corner', area: 'Claypath', lat: 54.7793, lng: -1.5705, city: 'durham' },
]

interface MockDeal {
  id: string
  venue_id: string
  title: string
  description: string | null
  category: DealCategory
  price_pence: number | null
  items: string[]
  days_of_week: number[]
  start_time: string
  end_time: string | null
  confirmed_days_ago: number
  featured: boolean
}

const ALL_WEEK = [1, 2, 3, 4, 5, 6, 7]

const SEED_DEALS: MockDeal[] = [
  { id: 'd-1', venue_id: 'v-lamp', title: 'Any 3 house cocktails for £15', description: 'Mix and match from the house list. Ask at the bar.', category: 'drinks', price_pence: 1500, items: ['Mojito', 'Espresso martini', 'Daiquiri'], days_of_week: [3, 6], start_time: '21:00', end_time: '02:00', confirmed_days_ago: 2, featured: true },
  { id: 'd-2', venue_id: 'v-ouse', title: 'House lager £3 a pint', description: 'Early-evening price on house lager and pale ale.', category: 'drinks', price_pence: 300, items: ['House lager', 'Pale ale'], days_of_week: [4, 5, 6], start_time: '17:00', end_time: '20:00', confirmed_days_ago: 1, featured: false },
  { id: 'd-3', venue_id: 'v-ouse', title: 'Pizza and a soft drink £9', description: 'Any 10" pizza with a soft drink.', category: 'food', price_pence: 900, items: ['10" pizza', 'Soft drink'], days_of_week: [6, 7], start_time: '12:00', end_time: '16:00', confirmed_days_ago: 0, featured: false },
  { id: 'd-4', venue_id: 'v-quay', title: 'Free entry before 11pm', description: 'Free entry with student ID before 11pm.', category: 'entry', price_pence: 0, items: [], days_of_week: [5, 6], start_time: '21:00', end_time: '23:00', confirmed_days_ago: 3, featured: false },
  { id: 'd-5', venue_id: 'v-osb', title: 'Burger and a drink £10', description: 'Classic or veggie burger with any drink under £5.', category: 'food', price_pence: 1000, items: ['Burger', 'Drink'], days_of_week: [1, 2, 3, 4, 6], start_time: '12:00', end_time: '21:00', confirmed_days_ago: 5, featured: false },
  { id: 'd-6', venue_id: 'v-hay', title: 'Double and a mixer £4.50', description: 'House spirits only.', category: 'drinks', price_pence: 450, items: ['House spirit', 'Mixer'], days_of_week: [2, 6], start_time: '20:00', end_time: '00:00', confirmed_days_ago: 1, featured: true },
  { id: 'd-7', venue_id: 'v-copper', title: 'Quiz night: free to play', description: 'Teams up to 6. Prizes for the top three.', category: 'other', price_pence: null, items: [], days_of_week: [2], start_time: '19:30', end_time: '22:00', confirmed_days_ago: 8, featured: false },
  { id: 'd-8', venue_id: 'v-bridge', title: '2 cocktails for £12', description: null, category: 'drinks', price_pence: 1200, items: ['Cocktail'], days_of_week: [4, 5, 6], start_time: '18:00', end_time: '21:00', confirmed_days_ago: 4, featured: false },
  { id: 'd-9', venue_id: 'v-cellar', title: '£2 entry with student ID', description: null, category: 'entry', price_pence: 200, items: [], days_of_week: [3], start_time: '22:00', end_time: '03:00', confirmed_days_ago: 12, featured: false },
  { id: 'd-10', venue_id: 'v-lamp', title: 'Sunday roast £8', description: 'Beef, chicken or nut roast.', category: 'food', price_pence: 800, items: ['Roast dinner'], days_of_week: [7], start_time: '12:00', end_time: '17:00', confirmed_days_ago: 6, featured: false },
  { id: 'd-11', venue_id: 'v-hay', title: 'Mocktails £3', description: 'Every alcohol-free cocktail on the menu.', category: 'drinks', price_pence: 300, items: ['Mocktail'], days_of_week: ALL_WEEK, start_time: '16:00', end_time: '23:00', confirmed_days_ago: 2, featured: false },
  { id: 'd-12', venue_id: 'v-cellar', title: 'Pints £2.50', description: 'Selected lagers.', category: 'drinks', price_pence: 250, items: ['Lager'], days_of_week: [1, 4, 6], start_time: '21:00', end_time: null, confirmed_days_ago: 20, featured: false },
  { id: 'd-13', venue_id: 'v-quay', title: '£2 shots', description: 'Any house shot. Jägerbombs £3.', category: 'drinks', price_pence: 200, items: ['House shot', 'Jägerbomb'], days_of_week: ALL_WEEK, start_time: '20:00', end_time: '02:00', confirmed_days_ago: 1, featured: false },
  { id: 'd-14', venue_id: 'v-ouse', title: '£3 pints of cider', description: 'Any cider on draught.', category: 'drinks', price_pence: 300, items: ['Pint of cider'], days_of_week: ALL_WEEK, start_time: '17:00', end_time: '23:00', confirmed_days_ago: 2, featured: false },
  { id: 'd-20', venue_id: 'v-market', title: 'Pie and a pint £8', description: 'Any pie with a pint or soft drink.', category: 'food', price_pence: 800, items: ['Pie', 'Pint or soft drink'], days_of_week: [5, 6, 7], start_time: '12:00', end_time: '15:00', confirmed_days_ago: 1, featured: false },
  { id: 'd-21', venue_id: 'v-viaduct', title: '2 cocktails for £10', description: null, category: 'drinks', price_pence: 1000, items: ['Cocktail'], days_of_week: [3, 6], start_time: '20:00', end_time: '00:00', confirmed_days_ago: 2, featured: true },
  { id: 'd-22', venue_id: 'v-elvet', title: 'Free entry before midnight', description: null, category: 'entry', price_pence: 0, items: [], days_of_week: [6], start_time: '22:00', end_time: '00:00', confirmed_days_ago: 3, featured: false },
  { id: 'd-23', venue_id: 'v-claypath', title: 'Jugs for £12', description: 'Selected jugs, serves 3–4.', category: 'drinks', price_pence: 1200, items: ['Jug'], days_of_week: [4], start_time: '19:00', end_time: '23:00', confirmed_days_ago: 4, featured: false },
  { id: 'd-24', venue_id: 'v-claypath', title: 'Loaded fries and a soft drink £6', description: null, category: 'food', price_pence: 600, items: ['Loaded fries', 'Soft drink'], days_of_week: ALL_WEEK, start_time: '17:00', end_time: '22:00', confirmed_days_ago: 1, featured: false },
]

// ---------------------------------------------------------------------------
// Persistent mock state (shared across tabs)
// ---------------------------------------------------------------------------

interface MockCheckin extends CheckinRow {
  venue_id: string
  user_id: string
}

interface MockEvent {
  venue_id: string
  deal_id: string
  type: 'view' | 'save' | 'checkin'
  at: string
}

interface MockDb {
  version: 1
  checkins: MockCheckin[]
  events: MockEvent[]
  confirmedAt: Record<string, string>
  drafts: (DraftDealRow & { request_city?: CitySlug })[]
  approved: MockDeal[]
  venues: Venue[]
}

interface MockAuth {
  user: AuthUser
  role: Role
  confirmed_18_at: string | null
}

function seedDrafts(): DraftDealRow[] {
  const now = Date.now()
  return [
    {
      id: 'draft-1', venue_id: 'v-cellar', venue_request: null, status: 'draft', poster_path: 'mock/poster-1.jpg', source_text: null,
      created_at: new Date(now - 40 * 60_000).toISOString(),
      title: 'Unlimited drinks wristband £15', description: 'Wristband gets you unlimited house drinks all night.',
      category: 'drinks', price_pence: 1500, items: ['House drinks'], days_of_week: [5], start_time: '22:00', end_time: '03:00',
      compliance_flags: ['Unlimited drinks for a fixed price may be an irresponsible promotion.'], confidence: 0.82,
    },
    {
      id: 'draft-2', venue_id: 'v-copper', venue_request: null, status: 'draft', poster_path: null,
      source_text: 'Thursdays 5–9pm: two burgers for the price of one at The Copper Kettle!',
      created_at: new Date(now - 15 * 60_000).toISOString(),
      title: 'Two burgers for the price of one', description: null,
      category: 'food', price_pence: null, items: ['Burger'], days_of_week: [4], start_time: '17:00', end_time: '21:00',
      compliance_flags: [], confidence: 0.91,
    },
  ]
}

function freshDb(): MockDb {
  return { version: 1, checkins: [], events: [], confirmedAt: {}, drafts: seedDrafts(), approved: [], venues: [] }
}

function loadDb(): MockDb {
  const db = rawLocal.read<MockDb | null>('mockdb', null)
  return db?.version === 1 ? db : freshDb()
}

function saveDb(db: MockDb): void {
  db.events = db.events.slice(-2000)
  db.checkins = db.checkins.slice(-500)
  rawLocal.write('mockdb', db)
}

function update<T>(fn: (db: MockDb) => T): T {
  const db = loadDb()
  const result = fn(db)
  saveDb(db)
  return result
}

// ---------------------------------------------------------------------------
// Cross-tab event bus (stands in for Supabase Realtime)
// ---------------------------------------------------------------------------

const bus = new EventTarget()
const authListeners = new Set<(user: AuthUser | null) => void>()

function emit(type: string, detail: unknown): void {
  bus.dispatchEvent(new CustomEvent(type, { detail }))
  rawLocal.write('mockbus', { type, detail, nonce: Math.random() })
}

function notifyAuth(): void {
  const user = rawLocal.read<MockAuth | null>('mockauth', null)?.user ?? null
  for (const listener of authListeners) listener(user)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === 'ncl:mockbus' && event.newValue) {
      try {
        const { type, detail } = JSON.parse(event.newValue) as { type: string; detail: unknown }
        bus.dispatchEvent(new CustomEvent(type, { detail }))
      } catch {
        /* ignore */
      }
    }
    if (event.key === 'ncl:mockauth') notifyAuth()
  })
}

function on<T>(type: string, handler: (detail: T) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<T>).detail)
  bus.addEventListener(type, listener)
  return () => bus.removeEventListener(type, listener)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Simulated network latency. Add ?mockerror to the URL to test error states. */
async function network(ms = 300): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms + Math.random() * 200))
  if (typeof location !== 'undefined' && location.search.includes('mockerror')) {
    throw new Error('Mock error: the server could not be reached.')
  }
}

function allVenues(db = loadDb()): Venue[] {
  return [...SEED_VENUES, ...db.venues]
}

function venueById(id: string | null | undefined, db = loadDb()): Venue | undefined {
  return allVenues(db).find((v) => v.id === id)
}

/** Start and end of a deal on a given night (local time). */
function windowFor(deal: MockDeal, night: Date): { start: Date; end: Date } {
  const start = new Date(night)
  start.setHours(0, minutesOf(deal.start_time), 0, 0)
  const end = new Date(night)
  if (!deal.end_time) {
    end.setHours(0, 28 * 60, 0, 0) // "late" = until 4am
  } else {
    end.setHours(0, minutesOf(deal.end_time), 0, 0)
    if (end <= start) end.setDate(end.getDate() + 1)
  }
  return { start, end }
}

function toRow(deal: MockDeal, night: Date, db: MockDb, now = new Date()): DealRow | null {
  const venue = venueById(deal.venue_id, db)
  if (!venue) return null
  const { start, end } = windowFor(deal, night)
  const confirmedAt = db.confirmedAt[deal.id] ?? new Date(now.getTime() - deal.confirmed_days_ago * 86_400_000).toISOString()
  const daysSince = Math.max(0, Math.floor((now.getTime() - new Date(confirmedAt).getTime()) / 86_400_000))
  return {
    id: deal.id,
    venue_id: deal.venue_id,
    title: deal.title,
    description: deal.description,
    category: deal.category,
    price_pence: deal.price_pence,
    items: deal.items,
    days_of_week: deal.days_of_week,
    start_time: deal.start_time,
    end_time: deal.end_time,
    valid_from: '2026-09-01',
    valid_until: null,
    last_confirmed_at: confirmedAt,
    venue_name: venue.name,
    area: venue.area,
    lat: venue.lat,
    lng: venue.lng,
    live_now: start <= now && now < end,
    days_since_confirmed: daysSince,
    featured: deal.featured,
  }
}

function dealsFor(city: CitySlug, night: Date, db: MockDb): DealRow[] {
  const day = isoDay(night)
  return [...SEED_DEALS, ...db.approved]
    .filter((d) => d.days_of_week.includes(day) && venueById(d.venue_id, db)?.city === city)
    .map((d) => toRow(d, night, db))
    .filter((d): d is DealRow => d !== null)
}

function findDeal(id: string, db = loadDb()): MockDeal | undefined {
  return [...SEED_DEALS, ...db.approved].find((d) => d.id === id)
}

function currentAuth(): MockAuth | null {
  return rawLocal.read<MockAuth | null>('mockauth', null)
}

function requireAuth(): MockAuth {
  const auth = currentAuth()
  if (!auth) throw new Error('Not signed in.')
  return auth
}

function setAuth(auth: MockAuth | null): void {
  rawLocal.write('mockauth', auth ?? undefined)
  notifyAuth()
}

function id(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return Math.abs(h)
}

function posterSvg(title: string): string {
  const safe = title.replace(/[<>&"]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<rect width="600" height="800" fill="#1d1530"/><rect x="30" y="30" width="540" height="740" fill="none" stroke="#c9b5ff" stroke-width="6"/>
<text x="300" y="200" fill="#ffffff" font-family="Arial" font-size="44" font-weight="700" text-anchor="middle">TONIGHT</text>
<foreignObject x="60" y="260" width="480" height="400"><div xmlns="http://www.w3.org/1999/xhtml" style="color:#fff;font:700 52px Arial;text-align:center">${safe}</div></foreignObject>
<text x="300" y="730" fill="#bbb" font-family="Arial" font-size="24" text-anchor="middle">Sample poster (mock data)</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

// Very small parser so the mock extract-deal reacts to pasted text.
const DAY_WORDS: [RegExp, number][] = [
  [/\bmon(day)?s?\b/i, 1], [/\btue(s|sday)?s?\b/i, 2], [/\bwed(nesday)?s?\b/i, 3], [/\bthu(rs|rsday)?s?\b/i, 4],
  [/\bfri(day)?s?\b/i, 5], [/\bsat(urday)?s?\b/i, 6], [/\bsun(day)?s?\b/i, 7],
]
const RISKY = /\b(unlimited|bottomless|all you can drink|drink as much|free bar|wasted|smashed|get drunk|down it)\b/i

function to24h(hour: number, ampm: string | undefined): number {
  if (!ampm) return hour
  const pm = ampm.toLowerCase() === 'pm'
  if (hour === 12) return pm ? 12 : 0
  return pm ? hour + 12 : hour
}

function draftFromText(text: string): DealDraft {
  const firstLine = text.split(/\n/)[0].trim()
  const price = text.match(/£\s?(\d+(?:\.\d{1,2})?)/)
  const days = DAY_WORDS.filter(([re]) => re.test(text)).map(([, d]) => d)
  const times = [...text.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi)]
  const fmt = (m: RegExpMatchArray) => `${String(to24h(Number(m[1]), m[3])).padStart(2, '0')}:${m[2] ?? '00'}`
  const lower = text.toLowerCase()
  const category: DealCategory = /pizza|burger|food|roast|wings|fries|pie|curry/.test(lower)
    ? 'food'
    : /entry|door|club/.test(lower)
      ? 'entry'
      : /pint|jug|cocktail|beer|wine|spirit|treble|double|shot|lager|cider|drink/.test(lower)
        ? 'drinks'
        : 'other'
  const flags: string[] = []
  if (RISKY.test(text)) flags.push('Wording may encourage excessive drinking.')
  if (!price) flags.push('No price found. Check the price before approving.')
  if (days.length === 0) flags.push('No day found. Check which nights it runs.')
  return {
    title: firstLine.slice(0, 70) || 'Untitled deal',
    description: text.length > firstLine.length ? text.slice(firstLine.length).trim().slice(0, 200) || null : null,
    category,
    price_pence: price ? Math.round(Number(price[1]) * 100) : null,
    items: [],
    days_of_week: days,
    start_time: times[0] ? fmt(times[0]) : null,
    end_time: times[1] ? fmt(times[1]) : null,
    compliance_flags: flags,
    confidence: Math.max(0.4, 0.95 - flags.length * 0.15),
  }
}

// ---------------------------------------------------------------------------
// The mock Api
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Societies, events and crawls (demo data; kept apart from MockDb so old saved demo data still loads)
// ---------------------------------------------------------------------------

interface MockSocial {
  societies: (Society & { city: CitySlug })[]
  members: { society_id: string; user_id: string; role: 'owner' | 'committee' }[]
  events: (Omit<SocietyEvent, 'society_name' | 'society_slug' | 'society_verified'> & { city: CitySlug })[]
  crawls: (PlannedCrawl & { created_by: string })[]
}

function seedSocial(): MockSocial {
  const at = (days: number, hour: number) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    d.setHours(hour, 0, 0, 0)
    return d.toISOString()
  }
  return {
    societies: [
      { id: 'soc-1', city: 'newcastle', name: 'Demo Hiking Society', slug: 'demo-hiking-society', university: 'Demo University', description: 'Weekend walks, then food. Demo data.', verified: true },
      { id: 'soc-2', city: 'newcastle', name: 'Demo Film Club', slug: 'demo-film-club', university: null, description: 'Films every Thursday. Demo data.', verified: false },
    ],
    members: [],
    events: [
      { event_id: 'ev-1', society_id: 'soc-1', city: 'newcastle', title: 'Social after the walk', description: 'Meet at the bar, food from 7pm.', starts_at: at(1, 19), ends_at: at(1, 22), status: 'scheduled', venue_id: 'v-ouse', venue_name: 'Ouseburn Social', area: 'Ouseburn', meeting_point: null, ticket_url: null, crawl_id: null },
      { event_id: 'ev-2', society_id: 'soc-2', city: 'newcastle', title: 'Film night and drinks', description: null, starts_at: at(4, 20), ends_at: null, status: 'scheduled', venue_id: null, venue_name: null, area: null, meeting_point: 'Outside the student union', ticket_url: null, crawl_id: null },
    ],
    crawls: [],
  }
}

function loadSocial(): MockSocial {
  return rawLocal.read<MockSocial | null>('mocksocial', null) ?? seedSocial()
}

function saveSocial(state: MockSocial): void {
  rawLocal.write('mocksocial', state)
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

const SAFETY_TIPS = [
  'Eat before you go, and drink water between drinks.',
  'Plan how you will get home before you set off.',
  'Stick with your group and keep your phone charged.',
]

export const mockApi: Api = {
  async dealsTonight(city) {
    await network()
    const now = new Date()
    const night = nightOf(now)
    const db = loadDb()
    return dealsFor(city, night, db).filter((d) => {
      const deal = findDeal(d.id, db)
      return deal ? windowFor(deal, night).end > now : false
    })
  },

  async dealsForNight(city, night) {
    await network()
    return dealsFor(city, parseLocalDate(night), loadDb())
  },

  async logDealEvent(dealId, type) {
    await network(100)
    update((db) => {
      const deal = findDeal(dealId, db)
      if (deal) db.events.push({ venue_id: deal.venue_id, deal_id: dealId, type, at: new Date().toISOString() })
    })
  },

  async confirm18() {
    await network(100)
    const auth = requireAuth()
    setAuth({ ...auth, confirmed_18_at: new Date().toISOString() })
  },

  async confirmDeal(dealId, stillOn) {
    await network()
    requireAuth()
    if (stillOn) update((db) => void (db.confirmedAt[dealId] = new Date().toISOString()))
  },

  async startCheckin(dealId) {
    await network()
    const auth = requireAuth()
    const deal = findDeal(dealId)
    if (!deal) throw new Error('That deal is no longer available.')
    return update((db) => {
      const now = Date.now()
      const active = new Set(db.checkins.filter((c) => !c.redeemed_at && Date.parse(c.expires_at) > now).map((c) => c.code))
      let code = ''
      do code = String(Math.floor(Math.random() * 10000)).padStart(4, '0')
      while (active.has(code))
      const row: MockCheckin = {
        id: id('chk'),
        deal_id: dealId,
        venue_id: deal.venue_id,
        user_id: auth.user.id,
        code,
        expires_at: new Date(now + 5 * 60_000).toISOString(),
        redeemed_at: null,
        created_at: new Date(now).toISOString(),
      }
      db.checkins.push(row)
      return { checkin_id: row.id, code: row.code, expires_at: row.expires_at }
    })
  },

  async getCheckin(checkinId) {
    await network(80)
    const row = loadDb().checkins.find((c) => c.id === checkinId)
    if (!row) return null
    const { venue_id: _v, user_id: _u, ...checkin } = row
    return checkin
  },

  watchCheckin(checkinId, onChange) {
    const off = on<{ checkinId: string }>('checkin_redeemed', (detail) => {
      if (detail.checkinId === checkinId) mockApi.getCheckin(checkinId).then((r) => r && onChange(r), () => {})
    })
    const timer = window.setInterval(() => {
      mockApi.getCheckin(checkinId).then((r) => r && onChange(r), () => {})
    }, 3000)
    return () => {
      off()
      window.clearInterval(timer)
    }
  },

  async redeemCheckin(venueId, code) {
    await network()
    const result = update((db) => {
      const now = Date.now()
      const matches = db.checkins.filter((c) => c.code === code).sort((a, b) => Date.parse(b.expires_at) - Date.parse(a.expires_at))
      const row = matches.find((c) => c.venue_id === venueId) ?? matches[0]
      if (!row) return { ok: false as const, message: 'Code not recognised. Check the four digits and try again.' }
      if (row.venue_id !== venueId) return { ok: false as const, message: 'That code is for a different venue.' }
      if (row.redeemed_at) return { ok: false as const, message: 'That code has already been used.' }
      if (Date.parse(row.expires_at) <= now) return { ok: false as const, message: 'That code has expired. Ask them to get a new one.' }
      row.redeemed_at = new Date(now).toISOString()
      db.events.push({ venue_id: venueId, deal_id: row.deal_id, type: 'checkin', at: row.redeemed_at })
      return { ok: true as const, dealTitle: findDeal(row.deal_id, db)?.title ?? 'Deal', checkinId: row.id }
    })
    if (!result.ok) return result
    emit('checkin_redeemed', { checkinId: result.checkinId })
    emit('checkin_event', { venueId })
    return { ok: true, dealTitle: result.dealTitle }
  },

  async venueStats(venueId, from, to) {
    await network()
    const db = loadDb()
    const tonight = localDate(nightOf())
    const rows: VenueStatsRow[] = []
    for (let d = parseLocalDate(from); localDate(d) <= to; d = addDays(d, 1)) {
      const night = localDate(d)
      const events = db.events.filter((e) => e.venue_id === venueId && localDate(nightOf(new Date(e.at))) === night)
      const count = (type: MockEvent['type']) => events.filter((e) => e.type === type).length
      const h = hash(venueId + night)
      const isTonight = night === tonight
      rows.push({
        night,
        views: (isTonight ? 18 : 25 + (h % 90)) + count('view'),
        saves: (isTonight ? 3 : 2 + (h % 14)) + count('save'),
        checkins: (isTonight ? 2 : h % 11) + count('checkin'),
      })
    }
    return rows.reverse()
  },

  watchVenueCheckins(venueId, onInsert, onStatus) {
    const off = on<{ venueId: string }>('checkin_event', (detail) => {
      if (detail.venueId === venueId) onInsert()
    })
    const ready = window.setTimeout(() => onStatus?.(true), 200)
    return () => {
      off()
      window.clearTimeout(ready)
    }
  },

  async listVenues(city) {
    await network()
    const venues = allVenues().sort((a, b) => a.name.localeCompare(b.name))
    return city ? venues.filter((v) => v.city === city) : venues
  },

  async createVenue(venue) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can add venues.')
    const row: Venue = { id: id('v'), ...venue }
    update((db) => void db.venues.push(row))
    return row
  },

  async myVenues() {
    await network()
    const auth = currentAuth()
    if (!auth) return []
    if (auth.role === 'admin') return allVenues()
    if (auth.role === 'staff') return SEED_VENUES.filter((v) => v.id === 'v-lamp' || v.id === 'v-ouse')
    return []
  },

  async uploadPoster(image) {
    await network(600)
    const auth = requireAuth()
    if (image.size > 8 * 1024 * 1024) throw new Error('That image is too large.')
    return `${auth.user.id}/${Date.now()}.jpg`
  },

  async extractDeal(input) {
    await network(1200)
    requireAuth()
    const db = loadDb()
    const text = input.post_text?.trim() ?? ''
    const typed = input.new_venue ?? null
    const venue =
      venueById(input.venue_id, db) ??
      (typed
        ? allVenues(db).find((v) => v.city === input.city_id && v.name.toLowerCase() === typed.name.toLowerCase())
        : allVenues(db).find((v) => text.toLowerCase().includes(v.name.toLowerCase()))) ??
      null
    // A typed name we don't know becomes a request, shared with other drafts that name it.
    const pending = db.drafts.find(
      (d) => d.request_city === input.city_id && d.venue_request && typed && d.venue_request.name.toLowerCase() === typed.name.toLowerCase(),
    )?.venue_request
    const request =
      venue || !typed
        ? null
        : (pending ?? { id: id('req'), city_id: input.city_id, name: typed.name, area: typed.area ?? null, lat: typed.lat ?? null, lng: typed.lng ?? null })
    const draft: DealDraft = text
      ? draftFromText(text)
      : {
          title: '2 cocktails for £10', description: 'Read from your poster (mock).', category: 'drinks', price_pence: 1000,
          items: ['Cocktail'], days_of_week: [6], start_time: '20:00', end_time: '23:00', compliance_flags: [], confidence: 0.74,
        }
    const draftId = id('draft')
    const result: ExtractDealResult = {
      venue_match: venue ? { id: venue.id, name: venue.name, area: venue.area } : null,
      new_venue: request ? { name: request.name, area: request.area ?? null } : null,
      drafts: [{ ...draft, id: draftId }],
    }
    update((store) => {
      store.drafts.unshift({
        ...draft,
        id: draftId,
        venue_id: venue?.id ?? null,
        venue_request: request,
        request_city: input.city_id as CitySlug,
        status: 'draft',
        poster_path: input.image_path ?? null,
        source_text: text || null,
        created_at: new Date().toISOString(),
      })
    })
    return result
  },

  async listDrafts() {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can see the review queue.')
    return loadDb().drafts
  },

  async posterUrl(path) {
    await network(150)
    const draft = loadDb().drafts.find((d) => d.poster_path === path)
    return posterSvg(draft?.title ?? 'Deal poster')
  },

  async approveDeal(dealId, override) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can approve deals.')
    update((db) => {
      const draft = db.drafts.find((d) => d.id === dealId)
      if (!draft) throw new Error('That draft has already been handled.')
      if (draft.compliance_flags.length > 0 && !override) throw new Error('This draft has flags. Use "Approve anyway" to override.')
      if (!draft.venue_id && draft.venue_request && draft.request_city) {
        // Approving creates the new venue (or reuses one with the same name).
        const req = draft.venue_request
        const city = draft.request_city
        const same = allVenues(db).find((v) => v.city === city && v.name.toLowerCase() === req.name.toLowerCase())
        if (!same && (req.lat === null || req.lng === null)) throw new Error(`Put ${req.name} on the map before approving.`)
        const venue = same ?? { id: id('v'), name: req.name, area: req.area ?? '', lat: req.lat!, lng: req.lng!, city }
        if (!same) db.venues.push(venue)
        for (const d of db.drafts) if (d.venue_request?.id === req.id) d.venue_id = venue.id
      }
      if (!draft.start_time || draft.days_of_week.length === 0) throw new Error('Add the days and a start time before approving.')
      if (!draft.venue_id) throw new Error('This draft has no venue yet. Add the venue first.')
      db.approved.push({
        id: `d-${draft.id}`,
        venue_id: draft.venue_id,
        title: draft.title,
        description: draft.description ?? null,
        category: draft.category,
        price_pence: draft.price_pence,
        items: draft.items ?? [],
        days_of_week: draft.days_of_week.length ? draft.days_of_week : [isoDay(new Date())],
        start_time: draft.start_time ?? '18:00',
        end_time: draft.end_time,
        confirmed_days_ago: 0,
        featured: false,
      })
      db.drafts = db.drafts.filter((d) => d.id !== dealId)
    })
  },

  async rejectDeal(dealId, reason) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can reject deals.')
    if (!reason.trim()) throw new Error('Please give a reason.')
    update((db) => void (db.drafts = db.drafts.filter((d) => d.id !== dealId)))
  },

  async adminStats(days) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can see stats.')
    // Practice numbers, so the tab has something to show without the backend.
    const today = new Date()
    const daily = Array.from({ length: days }, (_, i) => {
      const d = new Date(today)
      d.setDate(today.getDate() - (days - 1 - i))
      const wave = Math.round(6 + 5 * Math.sin(i / 2) + i / 2)
      return {
        day: localDate(d),
        new_people: Math.max(0, Math.round(wave / 2)),
        active_people: wave,
        views: wave * 9,
        checkins: Math.round(wave / 3),
        scans: i % 3 === 0 ? 1 : 0,
        crawls: i % 4 === 0 ? 1 : 0,
      }
    })
    const sum = (k: keyof (typeof daily)[number]) => daily.reduce((n, d) => n + (d[k] as number), 0)
    const week = daily.slice(-7)
    return {
      days,
      totals: {
        people: sum('new_people') + 12, guests: sum('new_people') + 9, new_today: daily.at(-1)!.new_people,
        new_7d: week.reduce((n, d) => n + d.new_people, 0), active_7d: Math.max(...week.map((d) => d.active_people)) + 4,
        views: sum('views') + 300, views_7d: week.reduce((n, d) => n + d.views, 0), checkins: sum('checkins'),
        redeemed: Math.round(sum('checkins') * 0.8), scans: sum('scans'), crawls: sum('crawls'), live_deals: SEED_DEALS.length,
      },
      daily,
      top_deals: SEED_DEALS.slice(0, 5).map((deal, i) => ({
        deal_id: deal.id, title: deal.title, venue: venueById(deal.venue_id, loadDb())?.name ?? '', city: 'newcastle',
        views: 60 - i * 9, checkins: 5 - i,
      })),
      cities: [{ city: 'newcastle', views_7d: 380 }, { city: 'durham', views_7d: 41 }],
    }
  },

  async updateVenueRequest(requestId, changes) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can edit drafts.')
    update((db) => {
      for (const d of db.drafts) {
        if (d.venue_request?.id === requestId && !d.venue_id) d.venue_request = { ...d.venue_request, ...changes }
      }
    })
  },

  async setDraftVenue(dealId, venueId) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can edit drafts.')
    update((db) => {
      const draft = db.drafts.find((d) => d.id === dealId)
      if (draft) draft.venue_id = venueId
    })
  },

  async setDraftWhen(dealId, when) {
    await network()
    if (requireAuth().role !== 'admin') throw new Error('Only admins can edit drafts.')
    update((db) => {
      const draft = db.drafts.find((d) => d.id === dealId)
      if (draft) Object.assign(draft, when)
    })
  },

  async societyEvents(city) {
    await network()
    const state = loadSocial()
    const societies = new Map(state.societies.map((s) => [s.id, s]))
    return state.events
      .filter((e) => e.city === city && Date.parse(e.ends_at ?? e.starts_at) > Date.now() - 4 * 3600_000)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map(({ city: _city, ...e }) => {
        const society = societies.get(e.society_id)
        return { ...e, society_name: society?.name ?? 'Society', society_slug: society?.slug ?? '', society_verified: Boolean(society?.verified) }
      })
  },

  async registerSociety(input) {
    await network()
    const auth = requireAuth()
    const name = input.name.trim()
    if (name.length < 2 || name.length > 80) throw new Error('Name must be 2 to 80 characters.')
    const state = loadSocial()
    if (state.members.filter((m) => m.user_id === auth.user.id && m.role === 'owner').length >= 3) {
      throw new Error('You can register at most 3 societies.')
    }
    const society = { id: id('soc'), city: input.city, name, slug: slugify(name), university: input.university || null, description: input.description || null, verified: false }
    state.societies.push(society)
    state.members.push({ society_id: society.id, user_id: auth.user.id, role: 'owner' })
    saveSocial(state)
    const { city: _city, ...rest } = society
    return rest
  },

  async mySocieties() {
    await network(150)
    const auth = currentAuth()
    if (!auth) return []
    const state = loadSocial()
    return state.members
      .filter((m) => m.user_id === auth.user.id)
      .map((m): MySociety | null => {
        const s = state.societies.find((x) => x.id === m.society_id)
        if (!s) return null
        const { city: _city, ...rest } = s
        return { ...rest, role: m.role }
      })
      .filter((s): s is MySociety => s !== null)
  },

  async postSocietyEvent(event) {
    await network()
    const auth = requireAuth()
    const state = loadSocial()
    if (!state.members.some((m) => m.society_id === event.society_id && m.user_id === auth.user.id)) {
      throw new Error('Only members of this society can post its events.')
    }
    if (Date.parse(event.starts_at) < Date.now()) throw new Error('Starts_at must be between now and a year ahead.')
    const society = state.societies.find((s) => s.id === event.society_id)!
    const venue = SEED_VENUES.find((v) => v.id === event.venue_id)
    state.events.push({
      event_id: id('ev'),
      society_id: event.society_id,
      city: society.city,
      title: event.title,
      description: event.description || null,
      starts_at: event.starts_at,
      ends_at: event.ends_at || null,
      status: 'scheduled',
      venue_id: venue?.id ?? null,
      venue_name: venue?.name ?? null,
      area: venue?.area ?? null,
      meeting_point: event.meeting_point || null,
      ticket_url: event.ticket_url || null,
      crawl_id: event.crawl_id || null,
    })
    saveSocial(state)
  },

  async planCrawl(input) {
    await network(900)
    const auth = requireAuth()
    const deals = await mockApi.dealsTonight(input.city_id)
    const wanted = Math.min(5, Math.max(2, input.stops ?? 4))
    const byVenue = new Map<string, DealRow>()
    for (const d of deals) {
      const best = byVenue.get(d.venue_id)
      if (!best || (d.price_pence ?? 1e9) < (best.price_pence ?? 1e9)) byVenue.set(d.venue_id, d)
    }
    const pool = [...byVenue.values()].filter((d) => d.lat !== null && d.lng !== null)
    if (pool.length < 2) throw new Error('Not enough deals tonight to plan a crawl.')
    // Nearest-neighbour from the cheapest venue, 45 minutes a stop.
    const route: DealRow[] = [pool.sort((a, b) => (a.price_pence ?? 1e9) - (b.price_pence ?? 1e9))[0]]
    while (route.length < Math.min(wanted, pool.length)) {
      const last = route[route.length - 1]
      const next = pool
        .filter((d) => !route.includes(d))
        .sort((a, b) => Math.hypot(a.lat! - last.lat!, a.lng! - last.lng!) - Math.hypot(b.lat! - last.lat!, b.lng! - last.lng!))[0]
      route.push(next)
    }
    const [h, m] = (input.start_time ?? '20:00').split(':').map(Number)
    let t = h * 60 + m
    const clock = (mins: number) => `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
    const stops: CrawlStop[] = route.map((d, i) => {
      const walk = i === 0 ? 0 : 8
      t += walk
      const arrive = t
      t += 45
      return {
        order: i + 1, venue_id: d.venue_id, venue_name: d.venue_name, area: d.area, lat: d.lat, lng: d.lng,
        deal_id: d.id, deal_title: d.title, category: d.category, price_pence: d.price_pence,
        arrive: clock(arrive), leave: clock(t), walk_minutes: walk, note: null,
      }
    })
    const crawl: PlannedCrawl & { created_by: string } = {
      id: id('crawl'), title: `${stops[0].area || 'Town'} crawl`, summary: `${stops.length} stops, demo planner.`,
      night_date: localDate(nightOf()), generated_by: 'fallback', is_public: false, stops, safety_tips: SAFETY_TIPS,
      created_at: new Date().toISOString(), created_by: auth.user.id,
    }
    const state = loadSocial()
    state.crawls.push(crawl)
    saveSocial(state)
    const { created_by: _by, ...plain } = crawl
    return {
      crawl: plain,
      estimated_spend_pence: stops.reduce((sum, s) => sum + (s.price_pence ?? 0), 0),
      warnings: ['Demo data: planned with the simple planner.'],
    }
  },

  async shareCrawl(crawlId) {
    await network()
    const auth = requireAuth()
    const state = loadSocial()
    const crawl = state.crawls.find((c) => c.id === crawlId)
    if (!crawl || crawl.created_by !== auth.user.id) throw new Error('Could not share the crawl: only the person who planned it can share it.')
    crawl.is_public = true
    saveSocial(state)
  },

  async getCrawl(crawlId) {
    await network()
    const auth = currentAuth()
    const crawl = loadSocial().crawls.find((c) => c.id === crawlId)
    if (!crawl || (!crawl.is_public && crawl.created_by !== auth?.user.id)) return null
    const { created_by: _by, ...plain } = crawl
    return plain
  },

  async getUser() {
    return currentAuth()?.user ?? null
  },

  onAuthChange(callback) {
    authListeners.add(callback)
    return () => void authListeners.delete(callback)
  },

  async signInAnonymously() {
    await network(200)
    const user: AuthUser = { id: id('anon'), email: null, isAnonymous: true }
    setAuth({ user, role: 'student', confirmed_18_at: null })
    return user
  },

  async signInWithPassword(email, password) {
    await network(400)
    const clean = email.trim().toLowerCase()
    if (!clean.includes('@') || !password) throw new Error('Enter your email and password.')
    const accounts = rawLocal.read<Record<string, true>>('mockaccounts', {})
    const role: Role = clean.startsWith('admin@') ? 'admin' : clean.startsWith('staff@') ? 'staff' : 'student'
    if (role === 'student' && !accounts[clean]) {
      throw new Error("That email and password don't match an account. Demo: staff@demo.test or admin@demo.test, any password.")
    }
    const user: AuthUser = { id: `user-${hash(clean)}`, email: clean, isAnonymous: false }
    setAuth({ user, role, confirmed_18_at: new Date().toISOString() })
    return user
  },

  async signUp(email, password) {
    await network(500)
    const clean = email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('Enter a valid email address.')
    if (password.length < 8) throw new Error('Use a password of at least 8 characters.')
    const accounts = rawLocal.read<Record<string, true>>('mockaccounts', {})
    if (accounts[clean] || clean.startsWith('staff@') || clean.startsWith('admin@')) {
      throw new Error('There is already an account with this email. Log in instead.')
    }
    rawLocal.write('mockaccounts', { ...accounts, [clean]: true })
    const user: AuthUser = { id: `user-${hash(clean)}`, email: clean, isAnonymous: false }
    setAuth({ user, role: 'student', confirmed_18_at: new Date().toISOString() })
    return user
  },

  async signOut() {
    await network(100)
    setAuth(null)
  },

  async getProfile() {
    const auth = currentAuth()
    if (!auth) return null
    const profile: Profile = { id: auth.user.id, role: auth.role, confirmed_18_at: auth.confirmed_18_at }
    return profile
  },
}
