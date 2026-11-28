// Night logic: night_date, live_now, validity windows, freshness and ordering.
// Fixed moments around Wednesday 25 Nov 2026 (London = UTC+0 in November), plus a BST case.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { createDb, rowsAs } from './helpers/db.ts';

let db: PGlite;
const A = 'aa000000-0000-4000-8000-00000000000a'; // featured on Wednesdays
const B = 'bb000000-0000-4000-8000-00000000000b';

type Listing = { title: string; live_now: boolean; days_since_confirmed: number; featured: boolean };

const at = (night: string, moment: string) =>
  db
    .query<Listing>(
      `select title, live_now, days_since_confirmed, featured
         from private.deals_at('nighttown', $1::date, $2::timestamptz)`,
      [night, moment],
    )
    .then((r) => r.rows);

const titles = (rows: Listing[]) => rows.map((r) => r.title);
const live = (rows: Listing[], title: string) => rows.find((r) => r.title === title)?.live_now;

before(async () => {
  db = await createDb();
  await db.exec(`
    insert into public.cities (id, name, timezone, centre_lat, centre_lng)
    values ('nighttown', 'Night Town', 'Europe/London', 54.97, -1.61);
    insert into public.venues (id, city_id, name, slug, area) values
      ('${A}', 'nighttown', 'Alpha', 'alpha', 'Town'),
      ('${B}', 'nighttown', 'Bravo', 'bravo', 'Town');
    insert into public.featured_slots (venue_id, iso_dow, starts_on, ends_on)
    values ('${A}', 3, '2026-11-01', '2026-11-30');
    insert into public.deals (venue_id, title, days_of_week, start_time, end_time,
                              valid_from, valid_until, status, last_confirmed_at) values
      ('${A}', 'Early doors',     '{3}',   '17:00', '19:00', '2026-11-01', null,         'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Past midnight',   '{3}',   '20:00', '02:00', '2026-11-01', null,         'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Thursday only',   '{4}',   '21:00', '23:00', '2026-11-01', null,         'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Till close',      '{3}',   '21:00', null,    '2026-11-01', null,         'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Ends Wednesday',  '{3}',   '18:00', '19:00', '2026-11-01', '2026-11-25', 'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Ended Tuesday',   '{3}',   '18:00', '19:00', '2026-11-01', '2026-11-24', 'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Starts Thursday', '{3,4}', '18:00', '19:00', '2026-11-26', null,         'live',  '2026-11-24 12:00Z'),
      ('${B}', 'Stale',           '{3}',   '18:00', '23:00', '2026-11-01', null,         'live',  '2026-11-10 12:00Z'),
      ('${B}', 'Thirteen days',   '{3}',   '22:00', '23:00', '2026-11-01', null,         'live',  '2026-11-12 01:00Z'),
      ('${B}', 'Just a draft',    '{3}',   '18:00', '23:00', '2026-11-01', null,         'draft', '2026-11-24 12:00Z'),
      ('${B}', 'Summer',          '{3}',   '20:00', '21:00', '2026-06-01', '2026-07-31', 'live',  '2026-06-30 12:00Z');
  `);
});

test('night_date: 23:59 Wed and 00:30 Thu are Wednesday night; 06:01 Thu is Thursday', async () => {
  const { rows } = await db.query<Record<string, string>>(`
    select private.night_date('Europe/London', '2026-11-25 23:59Z')::text as wed_2359,
           private.night_date('Europe/London', '2026-11-26 00:30Z')::text as thu_0030,
           private.night_date('Europe/London', '2026-11-26 05:59Z')::text as thu_0559,
           private.night_date('Europe/London', '2026-11-26 06:01Z')::text as thu_0601`);
  assert.deepEqual(rows[0], {
    wed_2359: '2026-11-25',
    thu_0030: '2026-11-25',
    thu_0559: '2026-11-25',
    thu_0601: '2026-11-26',
  });
});

test("night_date uses the city's timezone (BST in July)", async () => {
  const { rows } = await db.query<Record<string, string>>(`
    select private.night_date('Europe/London', '2026-07-01 05:30Z')::text as london,
           private.night_date('UTC', '2026-07-01 05:30Z')::text as utc`);
  // 05:30 UTC is 06:30 BST: already Wednesday's night in London, still Tuesday's in UTC.
  assert.deepEqual(rows[0], { london: '2026-07-01', utc: '2026-06-30' });
  assert.equal(live(await at('2026-07-01', '2026-07-01 19:30Z'), 'Summer'), true); // 20:30 BST
  assert.equal(live(await at('2026-07-01', '2026-07-01 20:30Z'), 'Summer'), false); // 21:30 BST
});

test('23:59 Wed: listing, live_now and order (featured, then live, then start time)', async () => {
  const rows = await at('2026-11-25', '2026-11-25 23:59Z');
  assert.deepEqual(titles(rows), ['Early doors', 'Past midnight', 'Till close', 'Ends Wednesday', 'Thirteen days']);
  assert.deepEqual(
    rows.map((r) => [r.title, r.live_now, r.featured]),
    [
      ['Early doors', false, true],
      ['Past midnight', true, false],
      ['Till close', true, false],
      ['Ends Wednesday', false, false],
      ['Thirteen days', false, false],
    ],
  );
});

test('00:30 Thu still counts as Wednesday night', async () => {
  const rows = await at('2026-11-25', '2026-11-26 00:30Z');
  assert.ok(!titles(rows).includes('Thursday only'));
  assert.ok(titles(rows).includes('Ends Wednesday'), 'valid_until is inclusive of its night');
  assert.equal(live(rows, 'Past midnight'), true);
  assert.equal(live(rows, 'Till close'), true);
  assert.equal(live(rows, 'Early doors'), false);
});

test('06:01 Thu counts as Thursday night', async () => {
  const rows = await at('2026-11-26', '2026-11-26 06:01Z');
  assert.deepEqual(titles(rows).sort(), ['Starts Thursday', 'Thursday only']);
  assert.ok(rows.every((r) => r.live_now === false));
});

test('windows past midnight: start inclusive, end exclusive', async () => {
  assert.equal(live(await at('2026-11-25', '2026-11-25 19:59Z'), 'Past midnight'), false);
  assert.equal(live(await at('2026-11-25', '2026-11-25 20:00Z'), 'Past midnight'), true);
  assert.equal(live(await at('2026-11-25', '2026-11-26 01:59Z'), 'Past midnight'), true);
  assert.equal(live(await at('2026-11-25', '2026-11-26 02:00Z'), 'Past midnight'), false);
  assert.equal(live(await at('2026-11-25', '2026-11-26 05:59Z'), 'Till close'), true);
});

test('in_window edge cases', async () => {
  const cases: [string | null, string | null, string, boolean][] = [
    ['20:00', '02:00', '19:59', false],
    ['20:00', '02:00', '00:00', true],
    ['20:00', '02:00', '05:00', false],
    ['17:00', '19:00', '18:00', true],
    ['17:00', '19:00', '00:30', false],
    ['21:00', null, '05:59', true],
    ['21:00', null, '20:59', false],
    ['18:00', '00:00', '23:59', true],
    ['18:00', '00:00', '00:00', false],
    ['00:00', '02:00', '00:30', true],
    ['00:00', '02:00', '23:00', false],
    [null, '02:00', '01:00', false],
  ];
  for (const [start, end, t, expected] of cases) {
    const { rows } = await db.query<{ hit: boolean }>(
      'select private.in_window($1::time, $2::time, $3::time) as hit',
      [start, end, t],
    );
    assert.equal(rows[0].hit, expected, `${start}-${end} at ${t}`);
  }
});

test('valid_from / valid_until boundaries', async () => {
  const wed = titles(await at('2026-11-25', '2026-11-25 20:00Z'));
  assert.ok(wed.includes('Ends Wednesday'));
  assert.ok(!wed.includes('Ended Tuesday'));
  assert.ok(!wed.includes('Starts Thursday'));
  const nextWed = titles(await at('2026-12-02', '2026-12-02 20:00Z'));
  assert.ok(!nextWed.includes('Ends Wednesday'));
  assert.ok(nextWed.includes('Starts Thursday'));
});

test('stale deals (> 14 days since confirmation) are left out', async () => {
  const rows = await at('2026-11-25', '2026-11-25 23:59Z');
  assert.ok(!titles(rows).includes('Stale'));
  assert.equal(rows.find((r) => r.title === 'Thirteen days')?.days_since_confirmed, 13);
  // Exactly 14 days is still fresh; one second later it is not.
  assert.ok(titles(await at('2026-11-25', '2026-11-26 01:00:00Z')).includes('Thirteen days'));
  assert.ok(!titles(await at('2026-11-25', '2026-11-26 01:00:01Z')).includes('Thirteen days'));
});

test('drafts never appear', async () => {
  assert.ok(!titles(await at('2026-11-25', '2026-11-25 20:00Z')).includes('Just a draft'));
});

test('public RPCs: anon can call them; they validate the city and night', async () => {
  const tonight = await rowsAs<Listing>(db, null, `select * from public.deals_tonight('newcastle')`);
  assert.ok(tonight.length >= 1, 'the seed has a deal every night');
  const nextWeek = await rowsAs<Listing>(
    db,
    null,
    `select * from public.deals_for_night('newcastle',
       private.night_date('Europe/London', now()) + 7)`,
  );
  assert.equal(nextWeek.length, tonight.length, 'same weekday next week lists the same deals');
  assert.ok(nextWeek.every((r) => r.live_now === false), 'nothing is live on a future night');
  await assert.rejects(rowsAs(db, null, `select * from public.deals_tonight('gotham')`), /unknown city/);
  await assert.rejects(
    rowsAs(db, null, `select * from public.deals_for_night('newcastle', null)`),
    /p_night is required/,
  );
});

test('seed: the featured venue goes first on Saturday nights', async () => {
  const rows = await db.query<{ venue_name: string; featured: boolean }>(
    `with tonight as (select private.night_date('Europe/London', now()) as d)
     select venue_name, featured
       from tonight, private.deals_at('newcastle', d + ((13 - extract(isodow from d)::int) % 7), now())`,
  );
  assert.equal(rows.rows[0].venue_name, 'The Dummy Data Tap');
  assert.equal(rows.rows[0].featured, true);
  assert.equal(rows.rows.filter((r) => r.featured).length, 1);
});
