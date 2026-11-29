# NCL Deals backend: API for the front end

Everything goes through `@supabase/supabase-js` with the **public anon key**. Row level security (RLS) and the RPCs below decide who can do what, so the front end never needs a secret.

```ts
import { createClient } from '@supabase/supabase-js'
import type { Database } from './types/database' // copy of src/types/database.ts

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)
```

## Conventions

| Thing | Format |
|---|---|
| Prices | Integer pence: `price_pence: 300` is £3.00. `null` means no single fixed price. |
| Days | ISO weekdays: 1 = Monday … 7 = Sunday. |
| Times | `"HH:MM:SS"`, local to the city. `end_time` earlier than `start_time` runs past midnight; `null` means until close. |
| Nights | 06:00 to 06:00 in the city's timezone (Europe/London). At 00:30 on Thursday, "tonight" is still Wednesday. |
| Dates | `"YYYY-MM-DD"`. Timestamps are ISO 8601 with an offset. |
| Errors | supabase-js gives `{ data: null, error: { code, message, hint } }`. HTTP status: 400 bad input, 401 sign in first, 403 not allowed, 404 not found, 409 conflict, 429 slow down. |

## Who can do what

Everyone can use the app. Browsing needs no account; everything interactive works after a one-tap anonymous sign-in (no email or password).

| Action | Not signed in | Signed in (anonymous is fine) | + confirmed 18+ | Venue staff | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Browse deals tonight or any night, venues, cities | ✓ | ✓ | ✓ | ✓ | ✓ |
| See societies, their upcoming events and shared crawls | ✓ | ✓ | ✓ | ✓ | ✓ |
| Log a view or save | ✓ | ✓ | ✓ | ✓ | ✓ |
| Confirm 18+ | | ✓ | | | |
| Upload a poster and run extract-deal, submit a draft deal | | ✓ | ✓ | ✓ | ✓ |
| Name a new venue with a deal (created when the deal is approved) | | ✓ | ✓ | ✓ | ✓ |
| Register a society, edit its page, post its events | | ✓ (own society) | ✓ | ✓ | ✓ |
| "Still on?" votes, start a check-in, plan a pub crawl | | | ✓ | ✓ | ✓ |
| Redeem codes, venue stats, live check-in feed | | | | own venue | all venues |
| Approve, reject or edit deals; see uploaded posters; manage venues, cities, featured slots; verify or hide societies | | | | | ✓ |

## Auth flow

1. **Browsing** needs no session.
2. **First interactive tap** (check-in, vote, poster upload): make sure there is a session. Sessions persist in the browser.
   ```ts
   const { data: { session } } = await supabase.auth.getSession()
   if (!session) await supabase.auth.signInAnonymously()
   ```
3. **18+ gate**: show your 18+ screen, then record it once (safe to call again; returns the first confirmation time):
   ```ts
   const { data: confirmedAt } = await supabase.rpc('confirm_18')
   ```
   Check it later with `supabase.from('profiles').select('role, confirmed_18_at').eq('id', user.id).single()`.
4. **Venue staff and admins** sign in with email and password (`supabase.auth.signInWithPassword`). Demo logins come from `npm run seed:users`. Nobody can change their own role.
5. Optional: an anonymous user can keep their account by adding an email later with `supabase.auth.updateUser({ email })`.

## Listings

### `deals_tonight(p_city)` and `deals_for_night(p_city, p_night)`

```ts
const { data, error } = await supabase.rpc('deals_tonight', { p_city: 'newcastle' })
const { data: friday } = await supabase.rpc('deals_for_night', { p_city: 'newcastle', p_night: '2026-12-04' })
```

Response: an array of deal listings.

```json
[
  {
    "deal_id": "de000000-0000-4000-8000-000000000007",
    "venue_id": "0d000000-0000-4000-8000-000000000005",
    "venue_name": "The Dummy Data Tap",
    "venue_slug": "the-dummy-data-tap",
    "area": "Ouseburn",
    "lat": 54.9727,
    "lng": -1.5897,
    "title": "£4 craft halves",
    "description": "Any craft beer on tap, by the half, until close. Demo deal.",
    "category": "drinks",
    "price_pence": 400,
    "items": ["half of craft beer"],
    "days_of_week": [6, 7],
    "start_time": "12:00:00",
    "end_time": null,
    "valid_from": "2026-10-29",
    "valid_until": null,
    "last_confirmed_at": "2026-11-28T08:00:00.123456+00:00",
    "live_now": true,
    "days_since_confirmed": 0,
    "featured": true
  }
]
```

- Only live, fresh deals appear (confirmed in the last 14 days, inside their valid dates, on that weekday).
- Order: featured first, then `live_now`, then start time on the night's clock (so 00:30 sorts after 23:00). Paid placement changes order only, never which deals appear.
- `live_now` is only ever true for tonight. For the map, group by `area` and use `lat`/`lng`.
- Errors: 404 `unknown city`, 400 `p_night is required`.

Venues and cities are plain tables anyone can read:

```ts
await supabase.from('cities').select('*')
await supabase.from('venues').select('id, name, slug, area, lat, lng, instagram_handle, website').eq('city_id', 'newcastle')
```

## Engagement

### `log_deal_event(p_deal_id, p_type)`: anyone

```ts
await supabase.rpc('log_deal_event', { p_deal_id: dealId, p_type: 'view' }) // or 'save'
```

Returns nothing. 404 if the deal isn't live. Signed-in users' events carry their id (users only see their own); venues only ever see counts.

### `confirm_deal(p_deal_id, p_still_on)`: signed in + 18+

```ts
const { data } = await supabase.rpc('confirm_deal', { p_deal_id: dealId, p_still_on: false }).single()
// { status: 'live', last_confirmed_at: '2026-11-28T19:02:11+00:00', ended_votes: 1 }
```

`true` refreshes `last_confirmed_at`. Three different people saying it has ended since the last confirmation set `status: 'needs_recheck'`, and the deal drops out of listings until an admin approves it again. One vote per person per deal per night; voting again changes it.

## Show at the bar

### `start_checkin(p_deal_id)`: signed in + 18+, deal on tonight

```ts
const { data, error } = await supabase.rpc('start_checkin', { p_deal_id: dealId }).single()
// { checkin_id: '…', code: '0427', expires_at: '2026-11-28T21:15:00+00:00',
//   deal_title: '£3 pints before midnight', venue_name: 'Sandbox Social' }
```

- Asking again while the code is pending returns the same code. Codes last 15 minutes.
- Errors: 403 `confirm you are 18+ first`, 409 `this deal is not on tonight`, 404 `deal not found`.
- To show "redeemed!" on the student's screen, poll their own row every few seconds:
  `supabase.from('checkins').select('status, redeemed_at').eq('id', checkinId).single()`.

### `redeem_checkin(p_venue_id, p_code)`: staff of that venue, or admin

```ts
const { data: dealTitle, error } = await supabase.rpc('redeem_checkin', { p_venue_id: venueId, p_code: '0427' })
// "£3 pints before midnight"
```

Errors: 403 `only staff of this venue can redeem codes`, 404 `code not found or expired` (also when it was already used), 400 if the code isn't 4 digits.

Which venues is the signed-in user staff of?

```ts
const { data } = await supabase.from('venue_staff').select('venue_id, venues(name, slug)')
```

### Realtime: the dashboard count

```ts
const channel = supabase
  .channel(`venue-${venueId}`)
  .on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'checkin_events', filter: `venue_id=eq.${venueId}` },
    (payload) => setRedeemed((n) => n + 1), // payload.new = { id, venue_id, deal_id, created_at }
  )
  .subscribe()

// on unmount
supabase.removeChannel(channel)
```

Only that venue's staff and admins receive these events (RLS), and they never contain user ids. Start the counter from `venue_stats` for tonight, then add events as they arrive.

### `venue_stats(p_venue_id, p_from, p_to)`: staff of that venue, or admin

```ts
const { data } = await supabase.rpc('venue_stats', { p_venue_id: venueId, p_from: '2026-11-22', p_to: '2026-11-28' })
// [{ night_date: '2026-11-22', views: 12, saves: 3, redeemed: 2 }, …] one row per night, quiet nights included
```

Nights are 06:00 to 06:00 local. At most 366 nights per call.

## Poster → deal

1. **Downscale in the browser** to about 1600 px on the long edge and export JPEG (this also converts iPhone HEIC). Max 5 MB; JPEG, PNG or WebP.
2. **Upload** into the user's own folder of the private `posters` bucket. Only admins can read posters back (to review drafts); nobody else can, not even the uploader.
   ```ts
   const { data: { user } } = await supabase.auth.getUser()
   const path = `${user!.id}/${Date.now()}.jpg`
   const { error } = await supabase.storage.from('posters').upload(path, jpegBlob, { contentType: 'image/jpeg' })
   ```
3. **Call the edge function** (signed in, anonymous is fine). Send `image_path`, `post_text` or both. `venue_id` is optional and skips venue matching. Or send the venue name the student typed as `new_venue: { name, area?, lat?, lng? }` (not both).
   ```ts
   const { data, error } = await supabase.functions.invoke('extract-deal', {
     body: { city_id: 'newcastle', image_path: path, post_text: caption, venue_id: knownVenueId },
   })
   if (error) {
     const { error: message } = await error.context.json() // our message, e.g. "Image too large: …"
   }
   ```

Response 200 (takes roughly 5 to 30 seconds; show a spinner):

```json
{
  "job_id": "5b0c…",
  "venue_name": "The Placeholder Arms",
  "venue_match": { "venue_id": "0d000000-0000-4000-8000-000000000001", "venue_name": "The Placeholder Arms", "similarity": 1 },
  "drafts": [
    {
      "id": "9f1e…",
      "status": "draft",
      "venue_id": "0d000000-0000-4000-8000-000000000001",
      "title": "£3 pints",
      "description": "House lager and cider. Conditions: Students welcome",
      "category": "drinks",
      "price_pence": 300,
      "items": ["pint"],
      "days_of_week": [1, 2, 3, 4, 5, 6, 7],
      "start_time": "17:00:00",
      "end_time": null,
      "valid_from": "2026-11-28",
      "valid_until": null,
      "compliance_flags": [],
      "source_type": "poster",
      "source_image_path": "<user id>/1732820000000.jpg",
      "created_by": "<user id>",
      "confidence": 0.94,
      "conditions": "Students welcome"
    }
  ],
  "notes": null,
  "warnings": []
}
```

- Drafts are never public. An admin approves them (below).
- `venue_match: null` means no venue in the city matched the name on the poster. An admin creates the venue (or picks one) and sets `venue_id` on the drafts. `warnings` says so in plain English.
- **New venues.** If the venue isn't one we have, it is requested automatically: either the name the student typed (`new_venue: { name, area?, lat?, lng? }`) or, if they didn't type one, the name read off the poster (street dropped). A typed name that matches one of our venues is used as that venue. Otherwise the drafts get `venue_id: null` and a `venue_request_id`, the response has `new_venue: { name, area }`, and `warnings` says so. A pin, if sent, must be within 25 km of the city centre (400 otherwise). Requests live in `venue_requests` (admins only; created by `request_venue`, service role), and the same name in the same city shares one pending request. Admins can fix `name`, `area`, `lat` and `lng` on a pending request. `approve_deal` then creates the venue (or uses an existing one in that city with the same name) and links every draft waiting on that request, in the same step; it refuses with "put … on the map before approving" while there's no pin. Rejected deals create no venue. The review queue reads it with `select('*, venue_request:venue_requests(id, city_id, name, area, lat, lng)')`.
- Limits: 20 calls per user per hour (429 with a `Retry-After` header in seconds). There is also an overall cap to protect the AI budget.
- Errors: 400 bad body, 401 not signed in, 403 `image_path` not in your own folder, 404 unknown city or poster not uploaded, 413 over 5 MB, 415 not JPEG/PNG/WebP, 422 the model couldn't or wouldn't read it, 502/503/504 AI service trouble (try again).

**Compliance flags** (Licensing Act 2003 mandatory conditions, CAP Code, Equality Act). A flagged deal can only be approved with `p_override: true` after a human has looked at it.

| Flag | Meaning |
|---|---|
| `unlimited_alcohol_fixed_price` | Unlimited or unspecified alcohol for free or a fixed fee ("bottomless", "all you can drink") |
| `drinking_game_or_speed_drinking` | Games or challenges to drink fast or a lot ("pint race", "down it") |
| `reward_for_drinking_within_24h` | Prizes or free drinks for drinking a set amount within 24 hours |
| `glamorises_drunkenness` | Glamorises being drunk or anti-social behaviour, or links drink with social or sexual success |
| `discriminatory` | Different prices or entry by sex, gender or another protected characteristic ("ladies drink free") |
| `not_fixed_price` | No single clear price ("from £2", "20% off", "happy hour prices") |

## Societies and events

Any signed-in user (anonymous is fine) can register a society and becomes its owner. The page is public straight away with `verified: false`; an admin can verify it or hide it. One person can register up to 3 societies.

```ts
const { data: society, error } = await supabase.rpc('register_society', {
  p_city: 'newcastle',
  p_name: 'Rock Climbing Society',
  p_university: 'Newcastle University', // optional, free text
  p_description: 'Weekly bouldering, then food.', // optional, max 1000
  p_instagram: '@ncl_climb', // optional
  p_website: 'https://climb.example', // optional, http(s) only
})
// → the societies row: { id, slug: 'rock-climbing-society', verified: false, status: 'active', … }
// Errors: 400 bad name/handle/website, 409 'you can register at most 3 societies', 404 unknown city
```

Society page and events:

```ts
const { data: society } = await supabase.from('societies').select('*').eq('city_id', 'newcastle').eq('slug', slug).single()
const { data: events } = await supabase.rpc('upcoming_events', { p_city: 'newcastle', p_society_id: society.id })

// Every upcoming event in the city, soonest first (max 100; p_limit to change)
const { data: all } = await supabase.rpc('upcoming_events', { p_city: 'newcastle' })
// [{ event_id, society_id, society_name, society_slug, society_verified, title, description,
//    starts_at, ends_at, status: 'scheduled' | 'cancelled', venue_id, venue_name, area, lat, lng,
//    meeting_point, ticket_url, crawl_id }]
```

"Upcoming" means it hasn't finished yet (or started under 4 hours ago when there's no end time). Events of hidden societies don't appear.

Running a society (members only; who runs a society is never public):

```ts
// Which societies do I run?
await supabase.from('society_members').select('role, societies(id, name, slug)')

// Owners edit the profile: name, university, description, instagram_handle, website
await supabase.from('societies').update({ description: 'New term, new walls' }).eq('id', societyId)

// Members post, edit, cancel and delete events
await supabase.from('society_events').insert({
  society_id: societyId,
  title: 'Freshers crawl',
  starts_at: '2026-12-04T19:00:00Z',
  ends_at: '2026-12-04T23:00:00Z', // optional, at most 3 days after the start
  venue_id: venueId, // optional, where it starts
  meeting_point: 'Outside Grey\'s Monument', // optional
  ticket_url: 'https://…', // optional
  crawl_id: crawlId, // optional, must be a shared crawl (below)
})
await supabase.from('society_events').update({ status: 'cancelled' }).eq('id', eventId)
```

`starts_at` must be between now and a year ahead. Owners can't verify their own society; that's `moderate_society` (admins).

## Pub crawl planner

Signed in and 18+. Claude picks and orders the stops from that night's live deals (it can't invent venues or deals); the server works out walking times and checks every stop is open when you'd arrive, then sets all the times. If the AI is down, a simple planner still produces a crawl (`generated_by: 'fallback'`, with a warning). At most 5 stops, 40 to 75 minutes each, and every crawl comes with the same safety tips.

```ts
const { data, error } = await supabase.functions.invoke('plan-crawl', {
  body: {
    city_id: 'newcastle',
    night: '2026-11-28', // optional, default tonight; up to 13 days ahead
    start_time: '20:00', // optional, default 20:00; tonight it moves to now if that has passed
    stops: 4, // optional, 2 to 5, default 4
    area: 'Ouseburn', // optional, where to start
    start_lat: 54.9738, start_lng: -1.6131, // optional, both or neither
    budget_pence: 2000, // optional, one deal at each stop
    include_food: true, // optional, default true
    vibe: 'cheap cocktails, nothing too loud', // optional, max 200 characters
  },
})
```

Response 200 (about 5 to 20 seconds):

```json
{
  "crawl": {
    "id": "c1a0…",
    "title": "City Centre to the Quayside",
    "summary": "Three easy stops, finishing by the river.",
    "night_date": "2026-11-28",
    "generated_by": "ai",
    "is_public": false,
    "stops": [
      {
        "order": 1,
        "venue_id": "0d000000-0000-4000-8000-000000000001",
        "venue_name": "The Placeholder Arms",
        "area": "City Centre",
        "lat": 54.9741,
        "lng": -1.6147,
        "deal_id": "…",
        "deal_title": "£3 house spirit & mixer",
        "category": "drinks",
        "price_pence": 300,
        "arrive": "20:00",
        "leave": "20:45",
        "walk_minutes": 0,
        "note": "Ease in with a cheap round."
      }
    ],
    "safety_tips": ["Eat before you go, and drink water between drinks.", "…"],
    "preferences": { "start_time": "20:00", "stops": 4, "…": "…" },
    "created_at": "…"
  },
  "estimated_spend_pence": 1100,
  "warnings": []
}
```

- Times are local "HH:MM"; `walk_minutes` is from the previous stop (estimated: straight line plus 30%, at walking pace).
- Errors: 400 bad input, 401 not signed in, 403 not 18+, 404 unknown city, 422 not enough deals that night after the start time, 429 rate limit (10 plans per person per hour; `Retry-After` in seconds).
- Deals with compliance flags are never used, even if an admin approved them with an override.

Crawls are saved and private to whoever planned them until they share them:

```ts
// My crawls (filter by me: shared crawls from other people are readable too)
await supabase.from('pub_crawls').select('*').eq('created_by', user.id).order('created_at', { ascending: false })

// Share (needed before attaching it to a society event), rename, delete
await supabase.from('pub_crawls').update({ is_public: true, title: 'Freshers crawl' }).eq('id', crawlId)
await supabase.from('pub_crawls').delete().eq('id', crawlId)

// Open a shared crawl (anyone, e.g. from an event's crawl_id)
await supabase.from('pub_crawls').select('*').eq('id', crawlId).single()
```

## Moderation (admins)

```ts
// Drafts waiting for review, newest first
await supabase.from('deals').select('*, venues(name)').eq('status', 'draft').order('created_at', { ascending: false })

// Fix a draft before approving (admins can edit any column)
await supabase.from('deals').update({ venue_id, start_time: '21:00', days_of_week: [3] }).eq('id', dealId)

// Approve: status 'live', last_confirmed_at = now. Returns the deal row.
await supabase.rpc('approve_deal', { p_deal_id: dealId })                    // 409 if flagged or incomplete
await supabase.rpc('approve_deal', { p_deal_id: dealId, p_override: true })  // after a human checked the flags

// Reject with a reason (shown to the submitter). Returns the deal row.
await supabase.rpc('reject_deal', { p_deal_id: dealId, p_reason: 'Not a current offer' })

// Venues and paid placement
await supabase.from('venues').insert({ city_id: 'newcastle', name, slug, area, lat, lng })
await supabase.from('featured_slots').insert({ venue_id, iso_dow: 6, starts_on: '2026-12-01', ends_on: '2026-12-31' })

// Societies: verify, or hide (and restore with p_status: 'active'). Returns the society row.
await supabase.rpc('moderate_society', { p_society_id: societyId, p_verified: true })
await supabase.rpc('moderate_society', { p_society_id: societyId, p_status: 'hidden' })
```

A deal needs a venue, at least one day and a start time before it can go live. Submitters can see their own deals, including rejected ones and the reason.

Admins can show the poster next to a draft. `source_image_path` is the path inside the `posters` bucket; the URL works for an hour and only admins can create one:

```ts
const { data } = await supabase.storage.from('posters').createSignedUrl(draft.source_image_path, 60 * 60)
// data?.signedUrl → use as <img src>
```

Anyone signed in can also submit a deal by hand. It always lands as a draft owned by them:

```ts
await supabase.from('deals').insert({ venue_id, title: '£2 shots', days_of_week: [3], start_time: '20:00', source_type: 'manual' })
```

## Internal (not callable from the browser)

`claim_extraction_job`, `match_venue`, `claim_crawl_request` and `crawl_candidates` are used by the edge functions with the service role.

## Known MVP limits

- Anonymous accounts are cheap to create, so a determined person could stack "still on?" votes, register throwaway societies or spread AI calls across accounts. Poster reads and crawl plans share an overall cap of 300 per hour that protects the AI budget, and admins can hide societies.
- Shared crawls show the planner's user id (`created_by`), like any public row that records its author.
- A society has one owner account; adding committee members isn't built yet (the `society_members` table supports it).
- Views and saves are not de-duplicated.
- Check-in codes are 4 digits and only work at the venue of the deal; staff can only redeem at their own venue.
