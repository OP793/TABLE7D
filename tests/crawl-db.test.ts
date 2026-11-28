// Database side of plan-crawl: the rate limit, the shared AI budget cap and candidate deals.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, asServiceRole, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;

const claimCrawl = (userId: string) =>
  asServiceRole(db, (tx) => tx.query<{ id: string }>('select public.claim_crawl_request($1) as id', [userId])).then(
    (r) => r.rows[0].id,
  );
const claimPoster = (userId: string) =>
  asServiceRole(db, (tx) => tx.query<{ id: string }>('select public.claim_extraction_job($1, null) as id', [userId])).then(
    (r) => r.rows[0].id,
  );
const candidates = (night: string) =>
  asServiceRole(db, (tx) =>
    tx.query<{ deal_id: string; venue_name: string }>('select deal_id, venue_name from public.crawl_candidates($1, $2::date)', [
      'newcastle',
      night,
    ]),
  ).then((r) => r.rows);

before(async () => {
  db = await createDb();
});

test('only the service role can call the planner helpers', async () => {
  const user = await createUser(db);
  await assert.rejects(rowsAs(db, user, 'select public.claim_crawl_request($1)', [user]), /permission denied/);
  await assert.rejects(rowsAs(db, null, `select * from public.crawl_candidates('newcastle', current_date)`), /permission denied/);
});

test('10 crawl plans per user per hour', async () => {
  const user = await createUser(db);
  for (let i = 0; i < 10; i++) assert.ok(await claimCrawl(user));
  const error = await claimCrawl(user).then(
    () => null,
    (e: { message: string; code?: string; detail?: string }) => e,
  );
  assert.match(error?.message ?? '', /rate limit: 10 crawl plans per hour/);
  assert.equal(error?.code, 'PT429');
  assert.ok(Number(error?.detail) >= 1);
});

test('poster reads and crawl plans share one 300-per-hour budget', async () => {
  await db.query('delete from public.crawl_requests');
  const heavy = await createUser(db);
  await db.query('insert into public.extraction_jobs (user_id) select $1 from generate_series(1, 300)', [heavy]);
  await assert.rejects(claimCrawl(await createUser(db)), /busy right now/);
  await db.query('delete from public.extraction_jobs');
  await db.query('insert into public.crawl_requests (user_id) select $1 from generate_series(1, 300)', [heavy]);
  await assert.rejects(claimPoster(await createUser(db)), /busy right now/);
  await db.query('delete from public.crawl_requests');
  assert.ok(await claimPoster(await createUser(db)));
});

test('crawl_candidates: the night\'s deals minus flagged ones and venues without coordinates', async () => {
  const saturday = (
    await db.query<{ d: string }>(
      `select (private.night_date('Europe/London', now()) + ((13 - extract(isodow from private.night_date('Europe/London', now()))::int) % 7))::text as d`,
    )
  ).rows[0].d;
  const before = await candidates(saturday);
  assert.deepEqual(before.map((c) => c.venue_name).sort(), ['Lorem Ipsum Lounge', 'Staging Wharf', 'The Dummy Data Tap']);

  // A live deal that an admin approved despite a compliance flag never goes into a crawl.
  await db.query(
    `insert into public.deals (venue_id, title, days_of_week, start_time, valid_from, status, last_confirmed_at, compliance_flags)
     values ($1, 'Flagged but approved', '{1,2,3,4,5,6,7}', '18:00', current_date - 7, 'live', now(), '{not_fixed_price}')`,
    [VENUE.placeholderArms],
  );
  // Nor does a venue the map can't place.
  await db.query(`update public.venues set lat = null, lng = null where id = $1`, [VENUE.stagingWharf]);
  const after = await candidates(saturday);
  assert.deepEqual(after.map((c) => c.venue_name).sort(), ['Lorem Ipsum Lounge', 'The Dummy Data Tap']);
});

test('seed: every night has deals at two or more venues, so a crawl can always be planned', async () => {
  const { rows } = await db.query<{ day: number; venues: number }>(
    `select d.day, count(distinct deals.venue_id)::int as venues
       from generate_series(1, 7) as d(day)
       left join public.deals on deals.status = 'live' and d.day = any (deals.days_of_week)
                             and deals.id::text like 'de000000-%' -- seed deals only
      group by d.day order by d.day`,
  );
  for (const row of rows) assert.ok(row.venues >= 2, `ISO day ${row.day} has ${row.venues} venue(s)`);
});
