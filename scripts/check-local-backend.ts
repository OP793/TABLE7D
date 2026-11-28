// End-to-end check of the calls the front end makes, through @supabase/supabase-js, against the
// local backend (npm run backend:local). Run: npm run check:local
//
// Student: browse → anonymous sign-in → 18+ → view/save → still-on → check-in code.
// Staff:   log in → their venues → stats → live feed → redeem the student's code.
// Student: sees the code redeemed. Admin: drafts, venues. Everyone: society events, crawl planner.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const ROOT = join(import.meta.dirname, '..')
const env = Object.fromEntries(
  readFileSync(join(ROOT, '.env.localbackend.local'), 'utf8')
    .split('\n')
    .filter((line) => line.includes('=') && !line.startsWith('#'))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]),
)
const URL_ = env.VITE_SUPABASE_URL
const KEY = env.VITE_SUPABASE_ANON_KEY
const PASSWORD = 'norbea-local-demo'
const client = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })

let step = 0
async function check(name: string, fn: () => Promise<void>) {
  step++
  try {
    await fn()
    console.log(`  ✔ ${step}. ${name}`)
  } catch (error) {
    console.log(`  ✘ ${step}. ${name}\n      ${(error as Error).message}`)
    process.exitCode = 1
  }
}

const tonight = (() => {
  const d = new Date()
  if (d.getHours() < 6) d.setDate(d.getDate() - 1)
  return d.toLocaleDateString('en-CA')
})()

console.log(`Checking ${URL_}`)
const student = client()
const staff = client()
const admin = client()
const visitor = client()
let dealId = ''
let venueId = ''
let checkinId = ''
let code = ''

await check('anyone can list tonight\'s deals (deals_tonight)', async () => {
  const { data, error } = await visitor.rpc('deals_tonight', { p_city: 'newcastle' })
  assert.ifError(error)
  assert.ok(Array.isArray(data) && data.length > 0, 'expected deals tonight')
  const row = data[0] as Record<string, unknown>
  for (const key of ['deal_id', 'venue_id', 'venue_name', 'area', 'lat', 'lng', 'title', 'live_now', 'featured', 'days_since_confirmed']) {
    assert.ok(key in row, `listing is missing ${key}`)
  }
})

await check('deals_for_night returns a week of nights', async () => {
  const d = new Date()
  for (let i = 0; i < 7; i++) {
    const night = new Date(d.getTime() + i * 86_400_000).toLocaleDateString('en-CA')
    const { data, error } = await visitor.rpc('deals_for_night', { p_city: 'newcastle', p_night: night })
    assert.ifError(error)
    assert.ok(Array.isArray(data))
  }
})

await check('anyone can read venues by city_id', async () => {
  const { data, error } = await visitor.from('venues').select('*').eq('city_id', 'newcastle').order('name')
  assert.ifError(error)
  assert.ok((data ?? []).length >= 6)
})

await check('anonymous sign-in, then confirm_18', async () => {
  const { data, error } = await student.auth.signInAnonymously()
  assert.ifError(error)
  assert.ok(data.user?.is_anonymous)
  const { data: confirmed, error: e2 } = await student.rpc('confirm_18')
  assert.ifError(e2)
  assert.ok(typeof confirmed === 'string')
  const { data: profile } = await student.from('profiles').select('id, role, confirmed_18_at').eq('id', data.user!.id).maybeSingle()
  assert.equal(profile?.role, 'student')
})

await check('pick a deal that is on tonight at a demo venue (the check-in needs one)', async () => {
  const { data } = await student.rpc('deals_tonight', { p_city: 'newcastle' })
  const { data: venues } = await visitor.from('venues').select('id, is_demo').eq('is_demo', 'true')
  const demoIds = new Set((venues ?? []).map((v) => v.id))
  const row = (data as { deal_id: string; venue_id: string }[]).find((d) => demoIds.has(d.venue_id))
  assert.ok(row, 'expected a deal at a demo venue tonight')
  dealId = row.deal_id
  venueId = row.venue_id
})

await check('log a view and a save (log_deal_event)', async () => {
  const { error } = await visitor.rpc('log_deal_event', { p_deal_id: dealId, p_type: 'view' })
  assert.ifError(error)
  const { error: e2 } = await student.rpc('log_deal_event', { p_deal_id: dealId, p_type: 'save' })
  assert.ifError(e2)
})

await check('still-on vote (confirm_deal)', async () => {
  const { data, error } = await student.rpc('confirm_deal', { p_deal_id: dealId, p_still_on: true }).single()
  assert.ifError(error)
  assert.equal((data as { status: string }).status, 'live')
})

await check('start a check-in (start_checkin) and poll it', async () => {
  const { data, error } = await student.rpc('start_checkin', { p_deal_id: dealId }).single()
  assert.ifError(error)
  const row = data as { checkin_id: string; code: string; expires_at: string }
  assert.match(row.code, /^\d{4}$/)
  checkinId = row.checkin_id
  code = row.code
  const { data: c, error: e2 } = await student.from('checkins').select('*').eq('id', checkinId).maybeSingle()
  assert.ifError(e2)
  assert.equal(c?.status, 'pending')
  assert.equal(c?.redeemed_at, null)
})

await check('staff log in and see their venues (venue_staff + venues)', async () => {
  const { error } = await staff.auth.signInWithPassword({ email: 'staff@demo.test', password: PASSWORD })
  assert.ifError(error)
  const { data: links, error: e2 } = await staff.from('venue_staff').select('venue_id')
  assert.ifError(e2)
  assert.ok((links ?? []).some((l) => l.venue_id === venueId), 'staff should be linked to the deal venue')
  const { data: profile } = await staff.from('profiles').select('id, role, confirmed_18_at').maybeSingle()
  assert.equal(profile?.role, 'venue_staff')
})

let liveEvents = 0
await check('staff subscribe to the live check-in feed (Realtime)', async () => {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Realtime did not subscribe')), 8000)
    staff
      .channel(`venue:${venueId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'checkin_events', filter: `venue_id=eq.${venueId}` }, () => {
        liveEvents++
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer)
          resolve()
        }
      })
  })
})

let before = 0
await check('venue_stats for tonight', async () => {
  const { data, error } = await staff.rpc('venue_stats', { p_venue_id: venueId, p_from: tonight, p_to: tonight })
  assert.ifError(error)
  const row = (data as { night_date: string; redeemed: number }[])[0]
  assert.equal(row.night_date, tonight)
  before = row.redeemed
})

await check('staff redeem the code (redeem_checkin) → live event, stats +1', async () => {
  const { data, error } = await staff.rpc('redeem_checkin', { p_venue_id: venueId, p_code: code })
  assert.ifError(error)
  assert.equal(typeof data, 'string')
  for (let i = 0; i < 30 && liveEvents === 0; i++) await new Promise((r) => setTimeout(r, 100))
  assert.equal(liveEvents, 1, 'expected one Realtime event')
  const { data: stats } = await staff.rpc('venue_stats', { p_venue_id: venueId, p_from: tonight, p_to: tonight })
  assert.equal((stats as { redeemed: number }[])[0].redeemed, before + 1)
})

await check('the same code cannot be redeemed twice', async () => {
  const { error } = await staff.rpc('redeem_checkin', { p_venue_id: venueId, p_code: code })
  assert.ok(error, 'expected an error')
})

await check('the student sees the check-in redeemed', async () => {
  const { data } = await student.from('checkins').select('*').eq('id', checkinId).maybeSingle()
  assert.equal(data?.status, 'redeemed')
  assert.ok(data?.redeemed_at)
})

await check('admin log in, read drafts and add a venue', async () => {
  const { error } = await admin.auth.signInWithPassword({ email: 'admin@demo.test', password: PASSWORD })
  assert.ifError(error)
  const { error: e2 } = await admin.from('deals').select('*').eq('status', 'draft').order('created_at', { ascending: false })
  assert.ifError(e2)
  const slug = `check-venue-${Date.now()}`
  const { data, error: e3 } = await admin
    .from('venues')
    .insert({ city_id: 'newcastle', name: 'Check Venue', slug, area: 'City Centre', lat: 54.97, lng: -1.61 })
    .select()
    .single()
  assert.ifError(e3)
  assert.equal((data as { slug: string }).slug, slug)
  await admin.from('venues').delete().eq('id', (data as { id: string }).id)
})

await check('students cannot add venues (RLS)', async () => {
  const { error } = await student.from('venues').insert({ city_id: 'newcastle', name: 'Nope', slug: 'nope-venue' })
  assert.ok(error, 'expected RLS to refuse')
})

await check('anyone can list upcoming society events', async () => {
  const { data, error } = await visitor.rpc('upcoming_events', { p_city: 'newcastle' })
  assert.ifError(error)
  assert.ok(Array.isArray(data) && data.length > 0, 'expected demo society events')
})

await check('plan-crawl plans a crawl (local backend: non-AI planner)', async () => {
  const { data, error } = await student.functions.invoke('plan-crawl', { body: { city_id: 'newcastle', stops: 3 } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json().catch(() => null)
    throw new Error(`${error.message} ${JSON.stringify(body)}`)
  }
  const crawl = (data as { crawl: { stops: unknown[]; generated_by: string } }).crawl
  assert.ok(crawl.stops.length >= 2)
})

await check('log out', async () => {
  for (const c of [student, staff, admin]) {
    const { error } = await c.auth.signOut()
    assert.ifError(error)
  }
})

for (const c of [student, staff, admin, visitor]) c.removeAllChannels()
console.log(process.exitCode ? '\nSome checks failed.' : '\nAll checks passed.')
process.exit(process.exitCode ?? 0)
