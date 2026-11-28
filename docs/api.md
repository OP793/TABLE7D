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
| Log a view or save | ✓ | ✓ | ✓ | ✓ | ✓ |
| Confirm 18+ | | ✓ | | | |
| Upload a poster and run extract-deal, submit a draft deal | | ✓ | ✓ | ✓ | ✓ |
| "Still on?" votes, start a check-in | | | ✓ | ✓ | ✓ |
| Redeem codes, venue stats, live check-in feed | | | | own venue | all venues |
| Approve, reject or edit deals; manage venues, cities, featured slots | | | | | ✓ |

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
2. **Upload** into the user's own folder of the private `posters` bucket. Nobody can read posters back from the browser.
   ```ts
   const { data: { user } } = await supabase.auth.getUser()
   const path = `${user!.id}/${Date.now()}.jpg`
   const { error } = await supabase.storage.from('posters').upload(path, jpegBlob, { contentType: 'image/jpeg' })
   ```
3. **Call the edge function** (signed in, anonymous is fine). Send `image_path`, `post_text` or both. `venue_id` is optional and skips venue matching.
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
```

A deal needs a venue, at least one day and a start time before it can go live. Submitters can see their own deals, including rejected ones and the reason. Poster images are readable by the service role only. If the review screen needs the photo, the uploader still has it locally; a signed-URL endpoint would be a small addition.

Anyone signed in can also submit a deal by hand. It always lands as a draft owned by them:

```ts
await supabase.from('deals').insert({ venue_id, title: '£2 shots', days_of_week: [3], start_time: '20:00', source_type: 'manual' })
```

## Internal (not callable from the browser)

`claim_extraction_job` and `match_venue` are used by the edge function with the service role.

## Known MVP limits

- Anonymous accounts are cheap to create, so a determined person could stack "still on?" votes or spread poster reads across accounts. The overall hourly cap protects the AI budget.
- Views and saves are not de-duplicated.
- Check-in codes are 4 digits and only work at the venue of the deal; staff can only redeem at their own venue.
