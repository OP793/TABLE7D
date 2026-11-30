// admin_stats: usage numbers for the admin Stats tab.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let admin: string;
let student: string;
let guest: string;

type Stats = {
  days: number;
  totals: Record<string, number>;
  daily: { day: string; new_people: number; active_people: number; views: number; checkins: number }[];
  top_deals: { title: string; views: number }[];
  cities: { city: string; views_7d: number }[];
};

const stats = (user: string, days?: number) =>
  rowsAs<{ s: Stats }>(db, user, 'select public.admin_stats($1) as s', [days ?? null]).then((r) => r[0].s);

before(async () => {
  db = await createDb();
  admin = await createUser(db, { role: 'admin' });
  student = await createUser(db);
  guest = await createUser(db, { anonymous: true });
  const { rows } = await db.query<{ id: string }>("select id from public.deals where status = 'live' order by title limit 2");
  // Views: two by the student, one by the guest, one by a browser with no account, one by the admin.
  for (const [deal, user] of [
    [rows[0].id, student],
    [rows[0].id, student],
    [rows[0].id, guest],
    [rows[1].id, null],
    [rows[1].id, admin],
  ] as const) {
    await db.query("insert into public.deal_events (deal_id, user_id, type) values ($1, $2, 'view')", [deal, user]);
  }
});

test('admins get totals, a day-by-day series and the top deals', async () => {
  const s = await stats(admin);
  assert.equal(s.days, 14);
  assert.equal(s.daily.length, 14);
  // People are students and guests, not admins.
  assert.equal(s.totals.people, 2);
  assert.equal(s.totals.guests, 1);
  assert.equal(s.totals.new_today, 2);
  assert.equal(s.totals.active_7d, 2, 'the admin and the no-account browser are not people');
  assert.equal(s.totals.views_7d, 5);
  const today = s.daily.at(-1)!;
  assert.deepEqual([today.new_people, today.active_people, today.views], [2, 2, 5]);
  assert.equal(s.top_deals[0].views, 3);
  assert.equal(s.cities.reduce((n, c) => n + c.views_7d, 0), 5);
});

test('the number of days is kept between 1 and 90', async () => {
  assert.equal((await stats(admin, 7)).daily.length, 7);
  assert.equal((await stats(admin, 500)).daily.length, 90);
  assert.equal((await stats(admin, 0)).daily.length, 1);
});

test('only admins can see stats', async () => {
  await assert.rejects(stats(student), /admins only/);
  await assert.rejects(rowsAs(db, null, 'select public.admin_stats()'), /permission denied/);
});
