// Deals an admin adds skip the review queue (approve_admin_drafts, called by extract-deal).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, asServiceRole, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let student: string;
let admin: string;

/** A draft as extract-deal saves it (service role). */
async function draft(by: string, opts: { startTime?: string | null; flags?: string[]; venue?: string | null; request?: string } = {}) {
  const { startTime = '21:00', flags = [], venue = VENUE.placeholderArms, request = null } = opts;
  const { rows } = await db.query<{ id: string }>(
    `insert into public.deals (title, days_of_week, start_time, venue_id, venue_request_id, compliance_flags, created_by)
     values ('£2 pints', '{2}', $1, $2, $3, $4::text[], $5) returning id`,
    [startTime, venue, request, flags, by],
  );
  return rows[0].id;
}

const approveAdminDrafts = (user: string, ids: string[]) =>
  asServiceRole(db, (tx) =>
    tx.query<{ ids: string[] }>('select public.approve_admin_drafts($1, $2::uuid[]) as ids', [user, ids]),
  ).then((r) => r.rows[0].ids);

const statusOf = (id: string) =>
  db.query<{ status: string; approved_by: string | null }>('select status, approved_by from public.deals where id = $1', [id])
    .then((r) => r.rows[0]);

before(async () => {
  db = await createDb();
  student = await createUser(db);
  admin = await createUser(db, { role: 'admin' });
});

test("an admin's complete deals go live, approved by that admin", async () => {
  const id = await draft(admin);
  assert.deepEqual(await approveAdminDrafts(admin, [id]), [id]);
  assert.deepEqual(await statusOf(id), { status: 'live', approved_by: admin });
});

test("a student's deals still wait for review", async () => {
  const id = await draft(student);
  assert.deepEqual(await approveAdminDrafts(student, [id]), []);
  assert.equal((await statusOf(id)).status, 'draft');
});

test("passing an admin's id doesn't approve someone else's draft", async () => {
  const id = await draft(student);
  assert.deepEqual(await approveAdminDrafts(admin, [id]), []);
  assert.equal((await statusOf(id)).status, 'draft');
});

test('flagged or incomplete admin deals stay in the queue; the rest still go live', async () => {
  const flagged = await draft(admin, { flags: ['unlimited_alcohol_fixed_price'] });
  const noTime = await draft(admin, { startTime: null });
  const noVenue = await draft(admin, { venue: null });
  const ok = await draft(admin);
  assert.deepEqual(await approveAdminDrafts(admin, [flagged, noTime, noVenue, ok]), [ok]);
  for (const id of [flagged, noTime, noVenue]) assert.equal((await statusOf(id)).status, 'draft');
});

test("a new venue with a pin is created when an admin's deal skips the queue; without a pin it waits", async () => {
  const pinned = await asServiceRole(db, (tx) =>
    tx.query<{ id: string }>("select public.request_venue('brighton', 'The Pinned Bar', $1, 'Kemptown', 50.82, -0.13) as id", [admin]),
  ).then((r) => r.rows[0].id);
  const unpinned = await asServiceRole(db, (tx) =>
    tx.query<{ id: string }>("select public.request_venue('brighton', 'The Unpinned Bar', $1) as id", [admin]),
  ).then((r) => r.rows[0].id);
  const a = await draft(admin, { venue: null, request: pinned });
  const b = await draft(admin, { venue: null, request: unpinned });
  assert.deepEqual(await approveAdminDrafts(admin, [a, b]), [a]);
  const venues = await db.query<{ name: string }>("select name from public.venues where name in ('The Pinned Bar', 'The Unpinned Bar')");
  assert.deepEqual(venues.rows.map((v) => v.name), ['The Pinned Bar']);
  assert.equal((await statusOf(b)).status, 'draft');
});

test('only the service role can call it', async () => {
  const id = await draft(admin);
  await assert.rejects(rowsAs(db, admin, 'select public.approve_admin_drafts($1, $2::uuid[])', [admin, [id]]), /permission denied/);
  assert.equal((await statusOf(id)).status, 'draft');
});
