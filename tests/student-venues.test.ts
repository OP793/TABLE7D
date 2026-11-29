// add_venue: any signed-in student can add a venue, with guard rails.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { createDb, createUser, rowsAs } from './helpers/db.ts';

type VenueRow = { id: string; name: string; area: string | null; lat: number; lng: number; city_id: string };

let db: PGlite;
let student: string;
let anonStudent: string;

// Brighton centre is 50.8225, -0.1372; Liverpool is 53.4048, -2.9806.
const add = (userId: string | null, city: string, name: string, lat = 50.8229, lng = -0.1395, area: string | null = 'The Lanes') =>
  rowsAs<VenueRow>(db, userId, 'select * from public.add_venue($1, $2, $3, $4, $5)', [city, name, area, lat, lng]).then(
    (rows) => rows[0],
  );

before(async () => {
  db = await createDb();
  student = await createUser(db);
  anonStudent = await createUser(db, { anonymous: true });
});

test('a student (anonymous is fine) can add a venue; it is public straight away', async () => {
  const venue = await add(anonStudent, 'brighton', '  The   Mesmerist ');
  assert.equal(venue.name, 'The Mesmerist');
  assert.equal(venue.city_id, 'brighton');
  assert.equal(venue.area, 'The Lanes');
  const seen = await rowsAs<{ slug: string }>(db, null, 'select slug from public.venues where id = $1', [venue.id]);
  assert.deepEqual(seen, [{ slug: 'the-mesmerist' }]);
});

test('the same name in the same city returns the existing venue instead of a duplicate', async () => {
  const first = await add(student, 'liverpool', 'Brewdog Seel Street', 53.4016, -2.9806);
  const again = await add(anonStudent, 'liverpool', 'brewdog  seel street', 53.4017, -2.9807);
  assert.equal(again.id, first.id);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.venues where city_id = 'liverpool' and slug like 'brewdog-seel-street%'`,
  );
  assert.equal(rows[0].n, 1);
});

test('not signed in: refused', async () => {
  await assert.rejects(add(null, 'brighton', 'Nowhere Bar'), /permission denied/);
});

test('pins far from the city, unknown cities and bad names are refused', async () => {
  await assert.rejects(add(student, 'brighton', 'Liverpool Pub', 53.4048, -2.9806), /too far from Brighton/);
  await assert.rejects(add(student, 'atlantis', 'Sunken Bar'), /Unknown city/);
  await assert.rejects(add(student, 'brighton', ' x '), /2 to 120 characters/);
  await assert.rejects(add(student, 'brighton', '!!!'), /letters or numbers/);
  await assert.rejects(add(student, 'brighton', 'No Pin Bar', null as unknown as number, null as unknown as number), /on the map/);
});

test('who added a venue is private', async () => {
  await assert.rejects(rowsAs(db, student, 'select * from private.venue_additions'), /permission denied/);
});

test('at most 10 new venues per person per day; admins are exempt', async () => {
  const busy = await createUser(db);
  for (let i = 1; i <= 10; i++) await add(busy, 'brighton', `Busy Bar ${i}`);
  await assert.rejects(add(busy, 'brighton', 'Busy Bar 11'), /at most 10 venues a day/);
  // An existing name still works: it doesn't create anything.
  assert.equal((await add(busy, 'brighton', 'Busy Bar 3')).name, 'Busy Bar 3');

  const admin = await createUser(db, { role: 'admin' });
  for (let i = 1; i <= 11; i++) await add(admin, 'brighton', `Admin Bar ${i}`);
});
