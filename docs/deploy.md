# Deploying the backend to the hosted Supabase project

No Docker needed. Run these from the repo root in PowerShell or Git Bash. `npx supabase` uses the CLI pinned in package.json (v3). Note that in v3, `db push` and `gen types` target a *local* database unless you pass `--remote`.

```bash
npm install                      # once

# 1. Log in (opens a browser) and link this folder to the project.
#    The ref is in the dashboard URL: https://supabase.com/dashboard/project/<project-ref>
npx supabase login
npx supabase link --project-ref <project-ref>

# 2. Schema, RLS, RPCs and storage bucket. Preview first, then apply.
#    If it asks for the database password: the one set when the project was created
#    (reset it under Project Settings -> Database).
npx supabase db push --remote --dry-run
npx supabase db push --remote

# 3. Demo data: 2 cities, 6 fictional venues, 12 deals (2+ venues every night), 1 featured slot,
#    2 fictional societies with upcoming events. Safe to re-run (it also refreshes the dates).
npx supabase db query --remote -f supabase/seed.sql

# 4. Edge function secrets, read from a git-ignored file so the key never lands in shell history.
#    Create supabase/functions/.env containing:
#      ANTHROPIC_API_KEY=sk-ant-...
#      CLAUDE_MODEL=claude-sonnet-5-5
npx supabase secrets set --env-file supabase/functions/.env

# 5. Deploy both functions. They check the caller's JWT themselves, hence --no-verify-jwt;
#    --use-api bundles on Supabase's side, so Docker isn't needed.
npx supabase functions deploy extract-deal plan-crawl --no-verify-jwt --use-api

# 6. Regenerate the front-end types from the live schema (overwrites src/types/database.ts).
npm run gen:types
```

**Anonymous sign-ins** (so judges and students can check in without an account): Dashboard → Authentication → Sign In / Providers → turn on **Allow anonymous sign-ins**. Keep "Allow new users to sign up" on. Don't use `supabase config push` for this: it would also push the local defaults in `supabase/config.jsonc` (such as `site_url`) to the hosted project.

**Front end (Netlify)** needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public key). Never the service role key.

## Check it works

```bash
cp .env.example .env             # then fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm test                         # all local tests, no network
npm run seed:users               # prints admin / staff / student demo logins (new passwords each run)
npm run smoke                    # the full loop against the hosted project; cleans up after itself
```

The smoke test uploads `scripts/fixtures/sample-poster.png` (a fictional poster for the demo venue "The Placeholder Arms"), runs extract-deal, approves the draft, checks it is in `deals_tonight`, starts and redeems a check-in, waits for the Realtime event and checks that `venue_stats` went up by one. Then it plans a crawl for tomorrow night with plan-crawl, registers a society, shares the crawl as a society event, and checks that a signed-out visitor can see the event and open the crawl. Two model calls in all, a few pence.

Real venues: fill in a copy of `supabase/seed/venues_template.csv`, then
`npm run import:venues -- path/to/venues.csv --dry-run` and run it again without `--dry-run`.

## If something fails

| Symptom | Fix |
|---|---|
| `db push` says a migration failed on `auth.users` or `storage.objects` | Paste the failing statement into the SQL editor (which runs as `postgres`) and tell the backend owner. |
| extract-deal returns 503 "not set up" | `ANTHROPIC_API_KEY` is missing: step 4, then redeploy (step 5). |
| plan-crawl answers but every crawl says "Used the simple planner" | Same cause: the AI isn't reachable, so the non-AI planner is filling in. Check step 4 and the function logs. |
| extract-deal returns 401 | The front end isn't signed in. Call `supabase.auth.signInAnonymously()` first. |
| `seed:users` can't create users | The project may reject the `demo.test` email domain. Set `SEED_EMAIL_DOMAIN` in `.env`. |
| No Realtime events | Check the `checkin_events` table is in the `supabase_realtime` publication (Database → Publications) and the dashboard user is staff of that venue. |

## Keys

`.env` and `supabase/functions/.env` are git-ignored. Everyone uses their own keys. If a key is ever committed or pushed, tell Oliver straight away: it has to be revoked in the dashboard, not just deleted from git.
