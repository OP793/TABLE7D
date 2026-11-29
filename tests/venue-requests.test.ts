// A student's new venue waits on their draft; approving the deal creates the venue in one step.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;
let admin: string;

/** What extract-deal does with the service role: one venue request, then its drafts. */
async function submit(name: string, opts: { city?: string; drafts?: number; startTime?: string | null } = {}) {
  const { city = 'newcastle', drafts = 1, startTime = '18:00' } = opts;
  const request = (
    await db.query<{ id: string }>(
      `insert into public.venue_requests (city_id, name, area, lat, lng, requested_by)
       values ($1, $2, 'Jesmond', 54.9862, -1.6043, $3) returning id`,
      [city, name, student],
    )
  ).rows[0].id;
  const ids: string[] = [];
  for (let i = 0; i < drafts; i++) {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.deals (title, days_of_week, start_time, venue_request_id, created_by)
       values ($1, '{1,2,3,4,5,6,7}', $2, $3, $4) returning id`,
      [`Deal ${i + 1} at ${name}`, startTime, request, student],
    );
    ids.push(rows[0].id);
  }
  return { request, ids };
}

const approve = (dealId: string) =>
  rowsAs<{ status: string; venue_id: string }>(db, admin, 'select * from public.approve_deal($1)', [dealId]).then(
    (r) => r[0],
  );

const venuesNamed = (name: string) =>
  db.query<{ id: string; slug: string; area: string; lat: number }>(
    'select id, slug, area, lat from public.venues where name = $1',
    [name],
  ).then((r) => r.rows);

before(async () => {
  db = await createDb();
  student = await createUser(db);
  admin = await createUser(db, { role: 'admin' });
});

test('nothing is public until approval; approving creates the venue and goes live in one step', async () => {
  const { request, ids } = await submit('The Lonsdale', { drafts: 2 });
  assert.deepEqual(await venuesNamed('The Lonsdale'), [], 'no venue before approval');

  const deal = await approve(ids[0]);
  assert.equal(deal.status, 'live');
  const [venue] = await venuesNamed('The Lonsdale');
  assert.equal(deal.venue_id, venue.id);
  assert.deepEqual([venue.slug, venue.area, venue.lat], ['the-lonsdale', 'Jesmond', 54.9862]);

  // The other draft from the same submission is linked to the venue too (still a draft).
  const { rows } = await db.query<{ venue_id: string; status: string }>(
    'select venue_id, status from public.deals where id = $1',
    [ids[1]],
  );
  assert.deepEqual(rows[0], { venue_id: venue.id, status: 'draft' });
  const req = await db.query<{ venue_id: string }>('select venue_id from public.venue_requests where id = $1', [request]);
  assert.equal(req.rows[0].venue_id, venue.id);

  await approve(ids[1]);
  assert.equal((await venuesNamed('The Lonsdale')).length, 1, 'approving the second deal makes no duplicate');
});

test('a request with the name of an existing venue uses that venue', async () => {
  const first = await submit('Hancock Pub');
  const existing = (await approve(first.ids[0])).venue_id;
  const second = await submit('  hancock   PUB ');
  assert.equal((await approve(second.ids[0])).venue_id, existing);
  assert.equal((await venuesNamed('Hancock Pub')).length, 1);
});

test('a rejected or incomplete deal creates no venue', async () => {
  const incomplete = await submit('Half Done Bar', { startTime: null });
  await assert.rejects(approve(incomplete.ids[0]), /needs a venue, at least one day and a start time/);
  assert.deepEqual(await venuesNamed('Half Done Bar'), []);

  const rejected = await submit('Joke Bar');
  await rowsAs(db, admin, `select * from public.reject_deal($1, 'Not a real deal')`, [rejected.ids[0]]);
  assert.deepEqual(await venuesNamed('Joke Bar'), []);
});

test('only admins see venue requests or turn them into venues', async () => {
  await submit('Secret Spot');
  assert.deepEqual(await rowsAs(db, student, `select * from public.venue_requests`), [], 'students see none');
  assert.deepEqual(await rowsAs(db, null, `select 1 from public.venue_requests`).catch((e) => e.message), 'permission denied for table venue_requests');
  assert.ok((await rowsAs(db, admin, `select * from public.venue_requests`)).length > 0);

  const { request, ids } = await submit('Sneaky Bar');
  await assert.rejects(rowsAs(db, student, 'select private.venue_for_request($1)', [request]), /admins only/);
  await assert.rejects(rowsAs(db, student, 'select * from public.approve_deal($1)', [ids[0]]), /admins only/);
  await assert.rejects(
    rowsAs(db, student, `insert into public.deals (title, venue_request_id) values ('x', $1)`, [request]),
    /permission denied/,
    'students cannot attach a draft to a request themselves',
  );
});
