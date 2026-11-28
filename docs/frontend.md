# NCL Deals: front end

Vite + React + TypeScript PWA. Every backend call is in `src/lib/api.ts`.

## Run it

```sh
npm install
cp .env.example .env.local   # then fill in, or leave VITE_USE_MOCKS=true
npm run dev                  # http://localhost:5173
npm run build                # type-check + production build into dist/
```

- `VITE_USE_MOCKS=true` serves typed fixtures from `src/lib/mocks.ts` (fictional venues). Mock state is shared between tabs, so two tabs act like two phones: show a code in one, redeem it at `/venue` in the other.
- Mock logins: `staff@demo.test` (venue staff) or `admin@demo.test` (admin), any password.
- Add `?mockerror` to the URL to see error states (and the offline cache).
- With mocks off, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Never commit real keys.

## Routes

| Route | Who | What |
| --- | --- | --- |
| `/` | students | Tonight: map/list, city, area and category filters, near me |
| `/week` | students | Next 7 nights |
| `/deal/:id` | students | Details, Still on?, Save, Show at the bar |
| `/deal/:id/checkin` | students | 4-digit code, countdown, tick when redeemed |
| `/add` | students | Poster photo or post text → extract-deal |
| `/saved` | students | Saved deals (this phone only) |
| `/venue` | staff | Keypad, live check-in counter, 14-night stats |
| `/admin` | admins | Review queue, add venue |
| `/about` | everyone | How it works, privacy, drinkaware link |

## Deploy (Netlify)

`netlify.toml` builds with `npm run build`, publishes `dist`, and redirects `/*` to `/index.html`. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_USE_MOCKS=false` in the Netlify site settings.

## Assumptions to confirm with the backend

The UI follows the agreed contract. Where it was silent, it assumes the following (each is in one place in `src/lib/api.ts`):

1. **`p_city` / `city_id`** are the city slug (`newcastle`, `durham`).
2. **`start_checkin`** returns `checkin_id`, `code`, `expires_at`.
3. **`checkins`** has a nullable `redeemed_at`; students can select their own rows, and the table is in the Realtime publication (UPDATE). The screen also polls every 3s.
4. **`checkin_events`** is in the Realtime publication (INSERT) and staff can select their venue's rows.
5. **`venue_stats`** rows are `{ night: 'YYYY-MM-DD', views, saves, checkins }`. A night runs until 6am.
6. **`redeem_checkin`** raises an error with a readable message on failure (shown to staff as-is), and returns the deal title (string or `{ deal_title }`).
7. **Staff → venues:** read from a `venue_staff(user_id, venue_id)` table; admins see all venues. Please confirm the real link.
8. **`log_deal_event` for `'view'`** is callable by the anon role, so browsing doesn't create accounts. Saves, confirms and check-ins sign in anonymously first, then call `confirm_18()`.
9. **Posters:** upload key is `{auth.uid()}/{timestamp}.jpg` in the private `posters` bucket; `image_path` sent to extract-deal is that key. Admins need read access for signed URLs.
10. **Drafts** are `deals` rows with `status = 'draft'` and fields `poster_path`, `source_text`, `compliance_flags`, `confidence`, `created_at`.
11. **Venues insert** takes `{ name, area, lat, lng, city }` (admins only).
12. There is no single-deal RPC, so `/deal/:id` searches tonight and the next 7 nights. A `deal_by_id` RPC would make cold deep links faster.
13. At least 3 seeded deals run on Saturdays, for the live demo.

## Notes

- Location for "Near me" stays in the browser and is never sent anywhere.
- The last deals response is kept in localStorage so the app opens offline; the service worker caches the app shell and recent map tiles.
- `.env.example` is committed with `git add -f` because `.gitignore` ignores `.env*`. Consider adding `!.env.example` to `.gitignore`.
