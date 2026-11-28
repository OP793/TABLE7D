# NorBea (TABLE7D)

Our Durham hackathon project: tonight's student drinks and food deals in Newcastle, on a map.

**Live site:** https://norbea.netlify.app

## What it does

- **Tonight and This week:** real deals at Newcastle City Centre and Jesmond bars, filtered by area and type (drinks, food, entry), on a map or as a list. Only deals that are on that night, and were confirmed recently, are shown.
- **Check-in codes:** a student opens a deal and gets a short code. Venue staff redeem it on the venue dashboard, which updates live and shows nightly stats.
- **Add a deal from a poster:** upload a photo of a poster or paste a post, and Claude reads it into draft deals. An admin reviews each one, and the backend flags anything that breaks responsible-drinking rules (for example unlimited drinks for a fixed price).
- **AI pub crawl planner:** plans a timed route through tonight's deals, with walking times, checks each deal is on when you arrive, and adds up the cost.
- **Societies:** society pages and events, which can link to a shared pub crawl.
- **Phone friendly:** an installable web app (PWA) with an app layout on phones.

Every listed deal was checked against the venue's own page, or a dated listing from this academic year, and keeps its source link.

## Tech

- **Front end:** Vite, React and TypeScript, React Router, Leaflet maps, vite-plugin-pwa. Hosted on Netlify.
- **Backend:** Supabase: Postgres with row-level security, RPC functions, Auth (including anonymous sign-in), Storage for posters, and Realtime for the venue dashboard.
- **AI:** Claude (`claude-sonnet-5-5`), called from two Supabase Edge Functions (Deno): `extract-deal` reads posters, and `plan-crawl` plans crawls.
- **Tests:** Node's built-in test runner, with the real migrations run on PGlite, plus an end-to-end smoke test against the hosted project.

## Run it

You need Node 22.22 or later.

```sh
npm install
npm test                    # 110 backend tests, no keys needed
```

**Front end on your machine, with a local backend (no keys, no Docker):**

```sh
npm run backend:local       # terminal 1: the real migrations and seed on PGlite
npm run dev:local           # terminal 2: the site at http://localhost:5173
```

**Front end against the hosted project:** copy `.env.example` to `.env.local`, fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key), then `npm run dev`. Set `VITE_USE_MOCKS=true` to use demo data instead.

**Backend scripts** (`.env` with `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`):

```sh
npm run import:venues -- supabase/seed/venues_newcastle.csv
npm run import:deals -- supabase/seed/deals_newcastle.json   # loads deals as drafts for admin review
npm run smoke               # end-to-end check against the hosted project
```

Deploying the backend and edge functions is covered in [`docs/deploy.md`](docs/deploy.md). The API is in [`docs/api.md`](docs/api.md), and the front end in [`docs/frontend.md`](docs/frontend.md).

Keys live only in `.env` and `.env.local`, which are git-ignored. Never commit them.

## Team

- **Oliver** ([@OP793](https://github.com/OP793)): team lead and backend (database, RPCs, edge functions, AI features, deployment).
- **Aaron** ([@aaronlin16-collab](https://github.com/aaronlin16-collab)): front end and the NorBea design.
- **Vithula** ([@Vithula1103](https://github.com/Vithula1103)): front end (pub crawl map, Tonight, Societies) and deal research.
- **Sam** ([@samricco10-debug](https://github.com/samricco10-debug)): deal research and data.
