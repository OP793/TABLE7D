# before-main: backend + front end together

`before-main` is what `main` will look like once the backend and the front end are merged: `main`, plus Oliver's backend (PR #1 `backend-mvp` and PR #2 `backend-societies-crawl`), plus the NorBea front end (`frontend`), joined up so the front end runs on the real backend. Nothing here changes the backend's SQL, edge functions or tests. Where the front end needs something the backend doesn't have, it's a GitHub issue for Oliver (list at the end).

Built on 28 November 2026.

## How to run it

```sh
npm install
npm run backend:local     # the real backend on your machine (no Docker, no keys)
npm run dev:local         # the front end against it → http://localhost:5173
npm run check:local       # optional: 19 end-to-end checks through supabase-js
npm test                  # the backend's own tests (110)
```

With the hosted project instead: put `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_USE_MOCKS=false` in `.env.local`, then `npm run dev`. Details in `docs/frontend.md`.

## Every change, in order

### 1. Merge the backend (`866262a`)
`main` + `origin/backend-societies-crawl`, which already contains `backend-mvp` (PR #1) and adds PR #2. No conflicts: the backend only touched `.gitignore` (`!.env.example`) among `main`'s files.

### 2. Merge the front end (`4d3cf15`)
`origin/frontend` (including Vithula's edits). Three files conflicted because both sides added them at the repo root, exactly as issue #3 predicted:

| File | Resolution |
|---|---|
| `package.json` | One file, name `norbea`. The front end's `dev` / `build` / `preview` scripts and dependencies, plus the backend's `test`, `import:venues`, `seed:users`, `smoke`, `make:poster`, `gen:types` scripts and dev dependencies (`@electric-sql/pglite`, `supabase` CLI). Node `>=22.22` (react-router 8 needs it; the backend asked for 22.18). |
| `package-lock.json` | Regenerated with `npm install` (9 packages added). |
| `.env.example` | One file: a front-end block (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_USE_MOCKS=false`) and the backend scripts block. Notes that the Anthropic key is used by both edge functions. |

Checked after the merge: `npm test` 110/110, front end type-checks and builds.

Also: the branch was created from `origin/main`, which made it track `main`; that tracking was removed so a plain `git push` can never target `main` (team rule).

### 3. A local backend and an end-to-end check (`ded8aa0`)
No Docker and no hosted keys were available, so to run the front end on the real backend:

- **`scripts/local-backend.ts`** (`npm run backend:local`): runs the backend's migrations and seed on PGlite (the in-process Postgres the backend's own tests use, with its `tests/helpers/supabase-shim.sql`) and serves the Supabase HTTP API the front end uses. Every request runs as the caller (role + JWT claims, as PostgREST does), so the backend's grants and RLS decide everything. Auth, RPCs, table reads/writes, Realtime for `checkin_events`, signed poster URLs and the real `plan-crawl` handler are covered. Data persists in `.local-backend/`.
- **`scripts/check-local-backend.ts`** (`npm run check:local`): 19 checks of the front end's calls through `@supabase/supabase-js`, from browsing to redeeming a code and seeing the live event.
- **`package.json`**: `backend:local`, `dev:local` (`vite --mode localbackend`) and `check:local` scripts.
- **`.gitignore`**: `.local-backend/`.

### 4. Connect the front end to the backend (`de14289`)

| File | Change | Why |
|---|---|---|
| `src/lib/api.ts` | Client typed with `Database` from `src/types/database.ts`; RPC names and arguments checked at build time | Catches any drift from the backend when its types are regenerated |
| | Staff venues: `venue_staff` (venue ids) then `venues` (two plain queries) | Works with plain PostgREST; no embed needed |
| | Check-ins: poll the student's own `checkins` row (`status`, `redeemed_at`) every 3 s; no Realtime subscription | `checkins` isn't in the Realtime publication (only `checkin_events` is) |
| | `start_checkin`: keep `deal_title` / `venue_name` | Shown on the code screen if the deal wasn't loaded |
| | Errors: backend messages tidied into sentences; bad log-in, anonymous sign-ins switched off, unconfirmed email, duplicate venue and network errors explained | Messages from RPCs are short and lower-case |
| | New calls: `societyEvents`, `registerSociety`, `mySocieties`, `postSocietyEvent`, `planCrawl`, `shareCrawl`, `getCrawl`, `setDraftVenue` | For the features in step 5 |
| `src/lib/backendMap.ts` | Maps from the generated types; `deal_listing` fields are all nullable, so listings get safe defaults; society events, crawls, flag labels | Pages never see backend shapes |
| `src/types/api.ts` | `lat`/`lng` nullable on listings and venues; check-in `status`; types for society events, societies, crawls, plan-crawl | Matches the real schema |
| `src/lib/deals.ts`, `DealCard`, `DealsMap`, `Deal.tsx`, `PubCrawl.tsx` | Venues without coordinates: kept off maps, last for "Closest to me", no distance on cards, directions by name, not offered in the crawl planner | `venues.lat/lng` are nullable (venues can be imported before they're placed) |
| `src/lib/mocks.ts` | Demo-data versions of every new call (demo societies and events, a simple crawl planner, sharing) | `VITE_USE_MOCKS=true` keeps working |

Checked in the browser: tonight's listings, deal page, still-on vote, save, check-in code, staff log-in, live counter, redeem, the student's tick.

### 5. Use more of the backend in the UI (`4d00ef1`)

| Where | Change | Backend |
|---|---|---|
| Societies page | Real upcoming society events; register a society; your societies; post an event (members only). The crew prototype stays below, labelled "Prototype" | `upcoming_events`, `register_society`, `society_members` + `societies`, `society_events` insert |
| Pub crawl | "Plan it for me" (3–5 stops from your start time): shows the backend's checked times, walking, notes, estimate, warnings and safety tips. "Send to my friends" on a planned crawl makes it public and gives a link | `plan-crawl`, `pub_crawls.is_public` |
| `/crawl/shared/:id` (new) | Opens a shared crawl for anyone, signed in or not | `pub_crawls` public rows |
| Admin review | Flag codes in plain English; drafts without a venue get a venue picker before approval | `deals.venue_id` update (admins), `approve_deal` needs a venue |
| Check-in screen | Handles the backend's `expired` status; venue and deal names from `start_checkin` | `checkins.status` |

Checked in the browser: register a society, post an event, plan and share a crawl, open it signed out, set a draft's venue and approve it, see it on Tonight.

### 6. Layout fix (`a1a095f`)
This week: a night's deal groups could be 5 px wider than a phone screen. Fixed.

## What was tested

- `npm test`: the backend's 110 tests pass on this branch.
- `npm run check:local`: 19/19 against the local backend.
- `npm run build`: type-check (against the backend's generated types) and production build pass.
- In the browser against the local backend, with two separate logins (student on `127.0.0.1`, staff/admin on `localhost`): browse → anonymous sign-in → 18+ → still-on vote → save → check-in code → staff log-in → venue dashboard live → redeem → counter +1 via Realtime → student sees the tick; admin review (refusal without a venue, set venue, approve, deal appears on Tonight); register a society, post an event; plan a crawl, share it, open it signed out; sign up; This week. No console errors. Phone width (375 px) checked on every page.
- Demo-data mode (`VITE_USE_MOCKS=true`) still works, including the new features.
- **Not yet tested against the hosted project**: its URL and public key aren't in the repo (as they shouldn't be). With them in `.env.local`, the same checks can run there.

## Backend gaps (GitHub issues for Oliver)

The front end has these, but the backend doesn't support them yet. Each is an issue assigned to @OP793:

| Front end | Missing in the backend | Issue |
|---|---|---|
| Your crew tonight (statuses, Join) | Friends/crew, nightly status, joining | #5 |
| Send a hand-built crawl to friends | Saving a crawl the user built (users can't insert `pub_crawls`) | #6 |
| Saved deals | A per-user saved list (only `save` events are logged) | #7 |
| Opening a deal by link | A single-deal RPC (`deal_by_id`) | #8 |
| Going live on the hosted project | The hosted settings and values the front end needs | #9 |
