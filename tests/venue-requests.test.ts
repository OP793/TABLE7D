// A student's new venue waits on their draft; approving the deal creates the venue in one step.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { asServiceRole, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;
let admin: string;

/** What extract-deal does with the service role: one venue request, then its drafts. */
async function submit(
  name: string,
  opts: { city?: string; drafts?: number; startTime?: string | null; pin?: boolean } = {},
) {
  const { city = 'newcastle', drafts = 1, startTime = '18:00', pin = true } = opts;
  const request = await requestVenue(city, name, pin ? [54.9862, -1.6043] : null);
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

const requestVenue = (city: string, name: string, pin: [number, number] | null, area = 'Jesmond') =>
  asServiceRole(db, (tx) =>
    tx.query<{ id: string }>('select public.request_venue($1, $2, $3, $4, $5, $6) as id', [
      city, name, student, area, pin?.[0] ?? null, pin?.[1] ?? null,
    ]),
  ).then((r) => r.rows[0].id);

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

test('the same new name in a city shares one pending request; a later pin fills it in', async () => {
  const first = await requestVenue('newcastle', 'Little Buildings', null);
  const second = await requestVenue('newcastle', ' little  buildings ', [54.9750, -1.6100]);
  assert.equal(second, first);
  const { rows } = await db.query<{ lat: number; lng: number }>('select lat, lng from public.venue_requests where id = $1', [first]);
  assert.deepEqual(rows[0], { lat: 54.975, lng: -1.61 });
  assert.notEqual(await requestVenue('liverpool', 'Little Buildings', null), first, 'other cities get their own');
  await assert.rejects(
    rowsAs(db, student, `select public.request_venue('newcastle', 'x', $1)`, [student]),
    /permission denied/,
    'only extract-deal (service role) creates requests',
  );
});

test('a new venue with no pin: approval waits until an admin places it', async () => {
  const { request, ids } = await submit('Pin Me Bar', { pin: false });
  await assert.rejects(approve(ids[0]), /put Pin Me Bar on the map before approving/);
  assert.deepEqual(await venuesNamed('Pin Me Bar'), []);

  // Students can't touch requests; admins can tidy the name and place the pin.
  const touched = await rowsAs(db, student, `update public.venue_requests set lat = 1, lng = 1 where id = $1 returning id`, [request]);
  assert.deepEqual(touched, []);
  await rowsAs(db, admin, `update public.venue_requests set name = 'Pin Me', lat = 54.97, lng = -1.61 where id = $1`, [request]);

  const deal = await approve(ids[0]);
  const [venue] = await venuesNamed('Pin Me');
  assert.equal(deal.venue_id, venue.id);
  assert.equal(venue.lat, 54.97);
});
