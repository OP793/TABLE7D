// Database side of extract-deal: the atomic rate limit and venue matching.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, asServiceRole, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;

const claim = (userId: string) =>
  asServiceRole(db, (tx) =>
    tx.query<{ id: string }>('select public.claim_extraction_job($1, $2) as id', [userId, `${userId}/p.jpg`]),
  ).then((r) => r.rows[0].id);

const match = (city: string, name: string) =>
  asServiceRole(db, (tx) =>
    tx.query<{ venue_id: string; venue_name: string; similarity: number }>(
      'select * from public.match_venue($1, $2)',
      [city, name],
    ),
  ).then((r) => r.rows[0] ?? null);

before(async () => {
  db = await createDb();
  student = await createUser(db);
});

test('only the service role can call the extraction helpers', async () => {
  await assert.rejects(
    rowsAs(db, student, 'select public.claim_extraction_job($1, null)', [student]),
    /permission denied/,
  );
  await assert.rejects(rowsAs(db, null, `select * from public.match_venue('newcastle', 'x')`), /permission denied/);
});

test('rate limit: 20 calls per user per hour, then 429 with seconds until a slot frees up', async () => {
  for (let i = 0; i < 20; i++) assert.match(await claim(student), /^[0-9a-f-]{36}$/);
  const error = await claim(student).then(
    () => null,
    (e: { message: string; detail?: string; code?: string }) => e,
  );
  assert.ok(error, '21st call must fail');
  assert.match(error.message, /rate limit: 20 poster reads per hour/);
  assert.equal(error.code, 'PT429');
  const seconds = Number(error.detail);
  assert.ok(seconds >= 1 && seconds <= 3600, `retry-after ${error.detail}`);

  await db.query(`update public.extraction_jobs set created_at = now() - interval '61 minutes' where user_id = $1`, [
    student,
  ]);
  assert.ok(await claim(student), 'jobs older than an hour no longer count');
});

test('global cap: 300 calls per hour across everyone', async () => {
  const busy = await createUser(db);
  await db.query(
    `insert into public.extraction_jobs (user_id) select $1 from generate_series(1, 300)`,
    [busy],
  );
  const fresh = await createUser(db);
  await assert.rejects(claim(fresh), /busy right now/);
  await db.query(`delete from public.extraction_jobs where user_id = $1`, [busy]);
  assert.ok(await claim(fresh));
});

test('match_venue: case, apostrophes and a leading "The" do not matter', async () => {
  for (const name of ['the placeholder arms', 'PLACEHOLDER ARMS', "The Placeholder Arms'", '  The   Placeholder Arms ']) {
    const hit = await match('newcastle', name);
    assert.equal(hit?.venue_id, VENUE.placeholderArms, name);
    assert.equal(hit?.similarity, 1, name);
  }
});

test('match_venue: close spellings match by trigram, unrelated names do not', async () => {
  assert.equal((await match('newcastle', 'Lorem Ipsum'))?.venue_id, VENUE.loremIpsum);
  assert.equal((await match('newcastle', 'Dummy Data Tap Ouseburn'))?.venue_id, VENUE.dummyDataTap);
  assert.equal(await match('newcastle', "Mimo's"), null);
  assert.equal(await match('newcastle', ''), null);
  assert.equal(await match('durham', 'The Placeholder Arms'), null, 'other cities are not searched');
});
