// Show at the bar: start_checkin, redeem_checkin, venue_stats, and who can see what.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, as, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;
let otherStudent: string;
let notConfirmed: string;
let staffA: string;
let staffB: string;
let admin: string;
let dealA: string; // at venue A, on every night
let dealA2: string; // at venue A, on every night
let dealOff: string; // at venue A, on every night except tonight

type Ticket = { checkin_id: string; code: string; expires_at: Date; deal_title: string; venue_name: string };
const A = VENUE.placeholderArms;
const B = VENUE.loremIpsum;

const start = (userId: string, dealId: string) =>
  rowsAs<Ticket>(db, userId, 'select * from public.start_checkin($1)', [dealId]).then((r) => r[0]);
const redeem = (userId: string, venueId: string, code: string) =>
  rowsAs<{ title: string }>(db, userId, 'select public.redeem_checkin($1, $2) as title', [venueId, code]).then(
    (r) => r[0].title,
  );

async function liveDeal(title: string, days: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.deals (venue_id, title, days_of_week, start_time, end_time, valid_from, status, last_confirmed_at)
     values ($1, $2, ${days}, '00:00', null, current_date - 7, 'live', now()) returning id`,
    [A, title],
  );
  return rows[0].id;
}

before(async () => {
  db = await createDb();
  student = await createUser(db);
  otherStudent = await createUser(db);
  notConfirmed = await createUser(db, { adult: false });
  staffA = await createUser(db, { role: 'venue_staff', staffOf: A });
  staffB = await createUser(db, { role: 'venue_staff', staffOf: B });
  admin = await createUser(db, { role: 'admin' });
  dealA = await liveDeal('Every night A', `'{1,2,3,4,5,6,7}'`);
  dealA2 = await liveDeal('Every night A two', `'{1,2,3,4,5,6,7}'`);
  dealOff = await liveDeal(
    'Not tonight',
    `array(select d from generate_series(1, 7) d
            where d <> extract(isodow from private.night_date('Europe/London', now())))::smallint[]`,
  );
});

test('start_checkin needs a signed-in 18+ user and a deal that is on tonight', async () => {
  await assert.rejects(rowsAs(db, null, 'select * from public.start_checkin($1)', [dealA]), /permission denied/);
  await assert.rejects(start(notConfirmed, dealA), /18\+/);
  await assert.rejects(start(student, dealOff), /not on tonight/);
  await assert.rejects(start(student, '00000000-0000-4000-8000-000000000000'), /deal not found/);
});

test('start_checkin returns a 4-digit code for 15 minutes, and the same code if asked again', async () => {
  const ticket = await start(student, dealA);
  assert.match(ticket.code, /^\d{4}$/);
  assert.equal(ticket.deal_title, 'Every night A');
  assert.equal(ticket.venue_name, 'The Placeholder Arms');
  const minutes = (ticket.expires_at.getTime() - Date.now()) / 60_000;
  assert.ok(minutes > 14 && minutes <= 15, `expires in ${minutes} minutes`);
  const again = await start(student, dealA);
  assert.deepEqual([again.checkin_id, again.code], [ticket.checkin_id, ticket.code]);
});

test('pending codes are unique at a venue', async () => {
  const codes = new Set<string>();
  for (let i = 0; i < 12; i++) {
    const user = await createUser(db);
    codes.add((await start(user, i % 2 ? dealA : dealA2)).code);
  }
  assert.equal(codes.size, 12);
  const { rows } = await db.query<{ dupes: number }>(
    `select count(*)::int as dupes from (
       select code from public.checkins where status = 'pending' group by venue_id, code having count(*) > 1) x`,
  );
  assert.equal(rows[0].dupes, 0);
});

test('a student sees only their own check-ins; staff never see check-in rows', async () => {
  const mine = await start(otherStudent, dealA);
  const visible = await rowsAs<{ id: string }>(db, otherStudent, 'select id from public.checkins');
  assert.deepEqual(visible.map((r) => r.id), [mine.checkin_id]);
  const others = await rowsAs<{ id: string }>(db, student, 'select id from public.checkins where id = $1', [mine.checkin_id]);
  assert.equal(others.length, 0);
  assert.equal((await rowsAs(db, staffA, 'select id from public.checkins')).length, 0);
});

test('only staff of that venue (or an admin) can redeem', async () => {
  const ticket = await start(student, dealA2);
  await assert.rejects(redeem(student, A, ticket.code), /only staff of this venue/);
  await assert.rejects(redeem(staffB, A, ticket.code), /only staff of this venue/);
  await assert.rejects(redeem(staffB, B, ticket.code), /code not found or expired/, 'the code belongs to venue A');
  assert.equal(await redeem(staffA, A, ticket.code), 'Every night A two');
  await assert.rejects(redeem(staffA, A, ticket.code), /code not found or expired/, 'single use');
  const adminTicket = await start(otherStudent, dealA2);
  assert.equal(await redeem(admin, A, adminTicket.code), 'Every night A two');
  await assert.rejects(redeem(staffA, A, '12a4'), /4-digit/);
});

test('expired codes cannot be redeemed, and asking again issues a fresh one', async () => {
  const user = await createUser(db);
  const ticket = await start(user, dealA);
  await db.query(`update public.checkins set expires_at = now() - interval '1 second' where id = $1`, [ticket.checkin_id]);
  await assert.rejects(redeem(staffA, A, ticket.code), /code not found or expired/);
  const fresh = await start(user, dealA);
  assert.notEqual(fresh.checkin_id, ticket.checkin_id);
  const { rows } = await db.query<{ status: string }>('select status from public.checkins where id = $1', [ticket.checkin_id]);
  assert.equal(rows[0].status, 'expired');
});

test('redeeming writes a user-free event that only that venue\'s staff and admins can read', async () => {
  const ticket = await start(otherStudent, dealA);
  await redeem(staffA, A, ticket.code);
  const forA = await rowsAs<Record<string, unknown>>(db, staffA, 'select * from public.checkin_events');
  assert.ok(forA.length >= 1);
  for (const event of forA) {
    assert.deepEqual(Object.keys(event).sort(), ['created_at', 'deal_id', 'id', 'venue_id']);
    assert.equal(event.venue_id, A);
  }
  assert.equal((await rowsAs(db, staffB, 'select id from public.checkin_events')).length, 0);
  assert.equal((await rowsAs(db, student, 'select id from public.checkin_events')).length, 0);
  assert.ok((await rowsAs(db, admin, 'select id from public.checkin_events')).length >= 1);
});

test('venue_stats: per-night views, saves and redemptions for that venue\'s staff only', async () => {
  const night = (await db.query<{ d: string }>(`select private.night_date('Europe/London', now())::text as d`)).rows[0].d;
  const stats = async (userId: string) =>
    rowsAs<{ night_date: Date; views: number; saves: number; redeemed: number }>(
      db,
      userId,
      `select * from public.venue_stats($1, $2::date - 1, $2::date)`,
      [A, night],
    );
  const before = (await stats(staffA)).at(-1)!;
  await rowsAs(db, null, `select public.log_deal_event($1, 'view')`, [dealA]);
  await rowsAs(db, student, `select public.log_deal_event($1, 'save')`, [dealA]);
  const ticket = await start(await createUser(db), dealA);
  await redeem(staffA, A, ticket.code);
  const rows = await stats(staffA);
  assert.equal(rows.length, 2, 'one row per night, including quiet ones');
  const tonight = rows.at(-1)!;
  assert.deepEqual(
    [tonight.views - before.views, tonight.saves - before.saves, tonight.redeemed - before.redeemed],
    [1, 1, 1],
  );
  assert.deepEqual(Object.keys(tonight).sort(), ['night_date', 'redeemed', 'saves', 'views']);
  assert.ok((await stats(admin)).length === 2);
  await assert.rejects(stats(staffB), /only staff of this venue/);
  await assert.rejects(stats(student), /only staff of this venue/);
  await assert.rejects(
    rowsAs(db, staffA, `select * from public.venue_stats($1, '2026-01-10', '2026-01-01')`, [A]),
    /at most 366 nights/,
  );
});

test('venue staff cannot reach any other user\'s id', async () => {
  // Memberships and profiles show only their own row; confirmations show nothing.
  const memberships = await rowsAs<{ user_id: string }>(db, staffA, 'select user_id from public.venue_staff');
  assert.deepEqual(memberships.map((m) => m.user_id), [staffA]);
  const profiles = await rowsAs<{ id: string }>(db, staffA, 'select id from public.profiles');
  assert.deepEqual(profiles.map((p) => p.id), [staffA]);
  await as(db, staffA, async (tx) => {
    const { rows } = await tx.query<{ n: number }>('select count(*)::int as n from public.confirmations');
    assert.equal(rows[0].n, 0);
  });
});
