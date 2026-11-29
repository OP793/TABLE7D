// Step 1 checks: migrations + seed apply, and the table-level security model holds.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, as, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;
let otherStudent: string;
let admin: string;

before(async () => {
  db = await createDb();
  student = await createUser(db);
  otherStudent = await createUser(db);
  admin = await createUser(db, { role: 'admin' });
});

test('every public table has row level security enabled', async () => {
  const { rows } = await db.query(
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
  );
  assert.deepEqual(rows, []);
});

test('seed loads four cities, six demo venues, twelve live deals and one featured slot', async () => {
  const { rows } = await db.query<Record<string, number>>(
    `select (select count(*) from public.cities)::int as cities,
            (select count(*) from public.venues where is_demo)::int as demo_venues,
            (select count(distinct area) from public.venues)::int as areas,
            (select count(*) from public.deals where status = 'live')::int as live_deals,
            (select count(*) from public.featured_slots)::int as featured`,
  );
  assert.deepEqual(rows[0], { cities: 4, demo_venues: 6, areas: 4, live_deals: 12, featured: 1 });
});

test('seed covers every night of the week', async () => {
  const { rows } = await db.query<{ day: number }>(
    `select distinct unnest(days_of_week)::int as day from public.deals where status = 'live' order by 1`,
  );
  assert.deepEqual(rows.map((r) => r.day), [1, 2, 3, 4, 5, 6, 7]);
});

test("seed areas use the front end's names (its area chips include City Centre, not Town)", async () => {
  const { rows } = await db.query<{ area: string }>('select distinct area from public.venues where is_demo order by 1');
  assert.deepEqual(rows.map((r) => r.area), ['City Centre', 'Jesmond', 'Ouseburn', 'Quayside']);
});

test('seed is safe to re-run', async () => {
  await db.exec((await import('node:fs')).readFileSync('supabase/seed.sql', 'utf8'));
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.deals');
  assert.equal(rows[0].n, 12);
});

test('anon can read public data but cannot write anything', async () => {
  const deals = await rowsAs(db, null, 'select id from public.deals');
  assert.equal(deals.length, 12);
  await assert.rejects(
    rowsAs(db, null, `insert into public.deals (title) values ('x')`),
    /permission denied/,
  );
  await assert.rejects(
    rowsAs(db, null, `insert into public.venues (city_id, name, slug) values ('newcastle', 'x', 'x')`),
    /permission denied/,
  );
  await assert.rejects(rowsAs(db, null, 'select * from public.profiles'), /permission denied/);
});

test('signed-in users can only create drafts, as themselves', async () => {
  const [row] = await rowsAs<{ status: string; created_by: string }>(
    db,
    student,
    `insert into public.deals (title, venue_id, days_of_week, start_time)
     values ('Sneaky', $1, '{1}', '20:00') returning status, created_by`,
    [VENUE.placeholderArms],
  );
  assert.deepEqual(row, { status: 'draft', created_by: student });
  // Columns like status / approved_by / last_confirmed_at are not insertable at all.
  await assert.rejects(
    rowsAs(db, student, `insert into public.deals (title, status) values ('x', 'live')`),
    /permission denied/,
  );
});

test('drafts are visible to their creator and admins, not to other users or anon', async () => {
  const visible = (userId: string | null) =>
    rowsAs(db, userId, `select id from public.deals where title = 'Sneaky'`).then((r) => r.length);
  assert.equal(await visible(student), 1);
  assert.equal(await visible(admin), 1);
  assert.equal(await visible(otherStudent), 0);
  assert.equal(await visible(null), 0);
});

test('only admins can update deals', async () => {
  const studentUpdate = await as(db, student, (tx) =>
    tx.query(`update public.deals set price_pence = 1 where title = 'Sneaky'`),
  );
  assert.equal(studentUpdate.affectedRows, 0);
  const adminUpdate = await as(db, admin, (tx) =>
    tx.query(`update public.deals set price_pence = 1 where title = 'Sneaky'`),
  );
  assert.equal(adminUpdate.affectedRows, 1);
});

test('users can change their display name but not their role or 18+ flag', async () => {
  await assert.rejects(
    rowsAs(db, student, `update public.profiles set role = 'admin' where id = $1`, [student]),
    /permission denied/,
  );
  await assert.rejects(
    rowsAs(db, student, 'update public.profiles set confirmed_18_at = now() where id = $1', [student]),
    /permission denied/,
  );
  const [mine] = await rowsAs<{ display_name: string }>(
    db,
    student,
    `update public.profiles set display_name = 'Sam' where id = $1 returning display_name`,
    [student],
  );
  assert.equal(mine.display_name, 'Sam');
  const theirs = await as(db, student, (tx) =>
    tx.query(`update public.profiles set display_name = 'Hacked' where id = $1`, [otherStudent]),
  );
  assert.equal(theirs.affectedRows, 0);
});

test('users read only their own profile; admins read all', async () => {
  assert.equal((await rowsAs(db, student, 'select id from public.profiles')).length, 1);
  const all = await db.query<{ n: number }>('select count(*)::int as n from public.profiles');
  assert.equal((await rowsAs(db, admin, 'select id from public.profiles')).length, all.rows[0].n);
});

test('non-admins cannot write venues, cities or featured slots', async () => {
  await assert.rejects(
    rowsAs(db, student, `insert into public.venues (city_id, name, slug) values ('newcastle', 'Fake', 'fake')`),
    /row-level security/,
  );
  const upd = await as(db, student, (tx) => tx.query(`update public.cities set name = 'X'`));
  assert.equal(upd.affectedRows, 0);
  await rowsAs(db, admin, `insert into public.venues (city_id, name, slug) values ('newcastle', 'Admin Made', 'admin-made')`);
});

test('RPC-only tables reject direct writes from API roles', async () => {
  for (const table of ['confirmations', 'checkins', 'checkin_events', 'deal_events', 'extraction_jobs']) {
    await assert.rejects(
      rowsAs(db, student, `insert into public.${table} default values`),
      /permission denied/,
      table,
    );
  }
});

test('posters: users upload only into their own folder; only admins can read them back', async () => {
  await rowsAs(db, student, `insert into storage.objects (bucket_id, name) values ('posters', $1)`, [
    `${student}/poster.jpg`,
  ]);
  await assert.rejects(
    rowsAs(db, student, `insert into storage.objects (bucket_id, name) values ('posters', $1)`, [
      `${otherStudent}/poster.jpg`,
    ]),
    /row-level security/,
  );
  await assert.rejects(
    rowsAs(db, null, `insert into storage.objects (bucket_id, name) values ('posters', 'anon/x.jpg')`),
    /row-level security/,
  );
  assert.equal((await rowsAs(db, student, 'select id from storage.objects')).length, 0, 'not even their own');
  assert.equal((await rowsAs(db, otherStudent, 'select id from storage.objects')).length, 0);
  assert.equal((await rowsAs(db, null, 'select id from storage.objects')).length, 0);
  const forAdmin = await rowsAs<{ name: string }>(db, admin, `select name from storage.objects where bucket_id = 'posters'`);
  assert.deepEqual(forAdmin.map((o) => o.name), [`${student}/poster.jpg`], 'admins can review posters');
  await db.exec(`insert into storage.buckets (id, name) values ('other', 'other');
                 insert into storage.objects (bucket_id, name) values ('other', 'private.jpg');`);
  const otherBucket = await rowsAs(db, admin, `select name from storage.objects where bucket_id = 'other'`);
  assert.equal(otherBucket.length, 0, 'the admin rule covers the posters bucket only');
  const [bucket] = (await db.query<{ public: boolean }>(`select public from storage.buckets where id = 'posters'`)).rows;
  assert.equal(bucket.public, false);
});

test('checkin_events has no user columns and is in the realtime publication', async () => {
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'checkin_events' order by ordinal_position`,
  );
  assert.deepEqual(rows.map((r) => r.column_name), ['id', 'venue_id', 'deal_id', 'created_at']);
  const pub = await db.query<{ tablename: string }>(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`,
  );
  assert.deepEqual(pub.rows.map((r) => r.tablename), ['checkin_events']);
});

test('cities reject unknown timezones', async () => {
  await assert.rejects(
    db.query(`insert into public.cities (id, name, timezone, centre_lat, centre_lng) values ('mars', 'Mars', 'Mars/Olympus', 0, 0)`),
    /unknown timezone/,
  );
});

test('live deals must have a venue, a night and a start time', async () => {
  await assert.rejects(
    db.query(`insert into public.deals (title, status) values ('Incomplete', 'live')`),
    /deals_complete_when_listed/,
  );
});
