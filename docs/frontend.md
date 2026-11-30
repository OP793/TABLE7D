# NorBea: front end

Vite + React + TypeScript website (also installable as a PWA). Dark mode only. Every backend call is in `src/lib/api.ts`, through a Supabase client typed with the backend's generated types (`src/types/database.ts`), so a wrong table, column or RPC argument fails `npm run build`. The backend itself is documented in [`docs/api.md`](api.md) and [`docs/deploy.md`](deploy.md).

## Run it

Three ways, from the repo root after `npm install`:

| | Commands | Backend |
|---|---|---|
| **Real backend, on your machine** (no Docker, no keys) | `npm run backend:local` then, in a second terminal, `npm run dev:local` | The backend's own migrations and seed on PGlite, served by `scripts/local-backend.ts` at `http://127.0.0.1:54321` |
| **Hosted backend** | `.env.local` with `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_USE_MOCKS=false`, then `npm run dev` | The hosted Supabase project |
| **Demo data only** | `.env.local` with `VITE_USE_MOCKS=true`, then `npm run dev` | None: typed fixtures in `src/lib/mocks.ts` |

Then open http://localhost:5173.

### The local backend (`npm run backend:local`)

- Loads every file in `supabase/migrations/` (new ones are applied on the next start) and re-runs `supabase/seed.sql` on each start so the demo deals stay fresh. Data persists in `.local-backend/` (git-ignored); delete that folder to start clean.
- Serves the parts of the Supabase API the front end uses, through the real `@supabase/supabase-js`: auth (anonymous, email + password, sign-up, refresh, log-out), every RPC and simple table reads/writes run as the caller (so grants and RLS apply exactly as written), Realtime inserts for `checkin_events` (RLS-filtered), signed poster URLs for admins, and the real `plan-crawl` handler. `plan-crawl` uses its simple (non-AI) planner locally; `extract-deal` needs the hosted project (Anthropic API).
- Local demo log-ins (printed when it starts; local only): `admin@demo.test`, `staff@demo.test` (staff of every demo venue), `student@demo.test`. They share one password, shown in the startup output.
- `npm run check:local` (with the local backend running) walks the whole flow through supabase-js: browse, anonymous sign-in, 18+, view/save, still-on vote, check-in code, staff log-in, live feed, redeem, stats, admin drafts and venues, society events, crawl planner. 19 checks.
- It is a development stand-in, not a production server: the hosted project is the real thing.

Two browser tabs on the same address share one login. To try student and staff side by side, use `http://127.0.0.1:5173` for one and `http://localhost:5173` for the other.

## Routes

| Route | Who | What | Backend |
| --- | --- | --- | --- |
| `/login` | everyone | Log in, make an account, or skip. Shown once on a first visit. Staff go to `/venue`, admins to `/admin` | auth: password sign-in, sign-up |
| `/` | everyone | Tonight: deal cards (sort by Suggested, Cheapest or Nearest), then the map under them | `deals_tonight` |
| `/week` | everyone | Seven day tiles; a night's deals grouped by start time | `deals_for_night` ×7 |
| `/deal/:id` | everyone | Details, still on?, show at the bar | `log_deal_event`, `confirm_deal` (signs in anonymously + `confirm_18` first) |
| `/deal/:id/checkin` | students | 4-digit code, countdown, tick when redeemed | `start_checkin`, polls own `checkins` row every 3 s |
| `/crawl` | students | Plan it for me, or build a route by hand; share a planned crawl | `plan-crawl`, `pub_crawls` (share) |
| `/crawl/shared/:id` | everyone | A shared pub crawl | `pub_crawls` (public rows) |
| `/societies` | everyone | Upcoming society events with a search box; register a society; post events | `upcoming_events`, `register_society`, `society_members`, `society_events` |
| `/social` | everyone | Goes to `/societies`, the first Social tab | none |
| `/venue` | staff | Keypad, live check-in counter, 14-night stats | `venue_staff`, `redeem_checkin`, `venue_stats`, Realtime `checkin_events` |
| `/admin` | admins | Review queue (set a venue, approve, approve anyway, reject), add a venue | `deals`, `approve_deal`, `reject_deal`, `venues`, posters bucket |
| `/me` | everyone | The phone's Me tab: log in or out, venue and admin links, drinkaware | auth |

**Phones (under 760px)** get an app layout instead of the site header and footer: a top bar (brand + city) and bottom tabs (Tonight, This week, Scan, Social, Me). Scan, in the middle, opens `/add` to scan a bar's board or poster. `src/components/PhoneChrome.tsx`, `src/pages/Me.tsx`, `src/styles/phone.css`; `App.tsx` switches with `useMediaQuery(PHONE)`. On computers the site header has Tonight, This week, Social and Add a deal.

**Social** is Societies and Pub crawl as two tabs under one heading, with a switch between them (`src/components/SocialTabs.tsx`). Each tab keeps its own address (`/societies`, `/crawl`), and the Social link in the header and the tab bar stays lit on both, and on shared crawls (`SOCIAL_PATHS`).

`/saved` and `/about` were removed; old links to them go to Tonight, and `/friends` goes to `/societies`. The footer has the drinkaware link and a venue log-in link.

The city dropdown is in the header. Newcastle, Brighton, Liverpool and Colchester are live; choosing Durham shows a "coming soon" message.

## How the front end maps the backend

`src/lib/backendMap.ts` turns the backend's rows into the front end's types, so pages don't care where data comes from:

- **Listings** (`deal_listing`): `deal_id` → `id`. The generated type marks every field nullable, so missing values get safe defaults; venues without coordinates are kept off maps, sorted last for "Closest to me" and left out of the crawl planner.
- **`venue_stats`**: `night_date` / `redeemed` → `night` / `checkins`.
- **Roles**: `venue_staff` → `staff`.
- **Venues**: read and inserted by `city_id` (the city slug), with a `slug` made from the name.
- **Drafts**: `source_image_path` → `poster_path`; compliance flag codes are shown in plain English.
- **extract-deal**: `venue_match { venue_id, venue_name }` → `{ id, name }`; `warnings` passed through.
- **Society events, pub crawls**: mapped from `upcoming_events` and `pub_crawls`.
- **Errors**: the backend's short messages ("this deal is not on tonight") become sentences; common auth errors get plain-English explanations.

## Deploy (Netlify)

`netlify.toml` builds with `npm run build`, publishes `dist`, and redirects `/*` to `/index.html`. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_USE_MOCKS=false` in the Netlify site settings. The hosted project needs anonymous sign-ins turned on (see `docs/deploy.md`).

## Not backed by the backend yet

Tracked as GitHub issues for the backend; see `docs/before-main.md` for the list and links.

- **Hand-built pub crawls** are saved in the browser only and can't be shared by link (only planned ones can).
- **Opening a deal by link** searches tonight and the next 7 nights (no single-deal RPC).

## Notes

- Location for "Closest to me" stays in the browser and is never sent anywhere.
- The last deals response is kept in localStorage so the site opens offline; the service worker caches the app shell and recent map tiles.
