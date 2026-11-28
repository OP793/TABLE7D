// RPCs: log_deal_event, confirm_18, confirm_deal, approve_deal, reject_deal.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let adult: string;
let notConfirmed: string;
let admin: string;
const voters: string[] = [];

const DEAL_EVENTS = 'de000000-0000-4000-8000-000000000001';
const DEAL_STILL_ON = 'de000000-0000-4000-8000-000000000002';
const DEAL_VOTES = 'de000000-0000-4000-8000-000000000003';
const tick = () => new Promise((resolve) => setTimeout(resolve, 5)); // keep now() strictly increasing

async function insertDraft(fields: string, values: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.deals (title, status, source_type, valid_from, ${fields})
     values ('Draft', 'draft', 'poster', current_date - 1, ${values}) returning id`,
    [VENUE.placeholderArms],
  );
  return rows[0].id;
}

before(async () => {
  db = await createDb();
  adult = await createUser(db);
  notConfirmed = await createUser(db, { adult: false });
  admin = await createUser(db, { role: 'admin' });
  for (let i = 0; i < 4; i++) voters.push(await createUser(db));
});

test('log_deal_event: anon and signed-in users log events for live deals only', async () => {
  await rowsAs(db, null, `select public.log_deal_event($1, 'view')`, [DEAL_EVENTS]);
  await tick();
  await rowsAs(db, adult, `select public.log_deal_event($1, 'save')`, [DEAL_EVENTS]);
  const { rows } = await db.query(
    'select user_id, type from public.deal_events where deal_id = $1 order by created_at',
    [DEAL_EVENTS],
  );
  assert.deepEqual(rows, [
    { user_id: null, type: 'view' },
    { user_id: adult, type: 'save' },
  ]);
  assert.equal((await rowsAs(db, adult, 'select id from public.deal_events')).length, 1, 'own rows only');
  const draft = await insertDraft('venue_id', '$1');
  await assert.rejects(rowsAs(db, null, `select public.log_deal_event($1, 'view')`, [draft]), /deal not found/);
  await assert.rejects(
    rowsAs(db, null, `select public.log_deal_event($1, 'click')`, [DEAL_EVENTS]),
    /invalid input value for enum/,
  );
});

test('confirm_18 records the first confirmation; anon cannot call it', async () => {
  const someone = await createUser(db, { adult: false });
  const [first] = await rowsAs<{ at: Date }>(db, someone, 'select public.confirm_18() as at');
  await tick();
  const [again] = await rowsAs<{ at: Date }>(db, someone, 'select public.confirm_18() as at');
  assert.ok(first.at instanceof Date);
  assert.equal(again.at.getTime(), first.at.getTime());
  await assert.rejects(rowsAs(db, null, 'select public.confirm_18()'), /permission denied/);
});

test('confirm_deal needs a signed-in, 18+ user and a live deal', async () => {
  await assert.rejects(
    rowsAs(db, null, 'select * from public.confirm_deal($1, true)', [DEAL_STILL_ON]),
    /permission denied/,
  );
  await assert.rejects(
    rowsAs(db, notConfirmed, 'select * from public.confirm_deal($1, true)', [DEAL_STILL_ON]),
    /18\+/,
  );
  const draft = await insertDraft('venue_id', '$1');
  await assert.rejects(rowsAs(db, adult, 'select * from public.confirm_deal($1, true)', [draft]), /deal not found/);
});

test('still_on = true refreshes last_confirmed_at', async () => {
  const before = await db.query<{ t: Date }>('select last_confirmed_at as t from public.deals where id = $1', [
    DEAL_STILL_ON,
  ]);
  const [result] = await rowsAs<{ status: string; last_confirmed_at: Date }>(
    db,
    adult,
    'select * from public.confirm_deal($1, true)',
    [DEAL_STILL_ON],
  );
  assert.equal(result.status, 'live');
  assert.ok(result.last_confirmed_at.getTime() > before.rows[0].t.getTime());
  assert.equal((await rowsAs(db, adult, 'select id from public.confirmations')).length, 1, 'own rows only');
});

test('three distinct "ended" votes since the last confirmation set needs_recheck', async () => {
  const [v1, v2, v3, v4] = voters;
  const vote = async (user: string, stillOn: boolean) => {
    await tick();
    const [row] = await rowsAs<{ status: string; ended_votes: number }>(
      db,
      user,
      'select * from public.confirm_deal($1, $2)',
      [DEAL_VOTES, stillOn],
    );
    return row;
  };
  assert.equal((await vote(v1, false)).ended_votes, 1);
  assert.equal((await vote(v1, false)).ended_votes, 1, 're-voting does not count twice');
  assert.equal((await vote(v2, false)).ended_votes, 2);
  await vote(v3, true); // a fresh confirmation wipes the slate
  assert.equal((await vote(v2, false)).ended_votes, 1);
  assert.equal((await vote(v1, false)).ended_votes, 2);
  const third = await vote(v4, false);
  assert.deepEqual([third.status, third.ended_votes], ['needs_recheck', 3]);
  const listed = await rowsAs<{ deal_id: string }>(
    db,
    null,
    `select deal_id from public.deals_for_night('newcastle', '2026-11-27')`,
  );
  assert.ok(!listed.some((r) => r.deal_id === DEAL_VOTES), 'needs_recheck deals drop out of listings');
});

test('approve_deal: admins only; flagged deals need p_override; drafts must be complete', async () => {
  const flagged = await insertDraft(
    'venue_id, days_of_week, start_time, compliance_flags',
    `$1, '{1,2,3,4,5,6,7}', '18:00', '{discriminatory}'`,
  );
  await assert.rejects(rowsAs(db, adult, 'select * from public.approve_deal($1)', [flagged]), /admins only/);
  await assert.rejects(
    rowsAs(db, admin, 'select * from public.approve_deal($1)', [flagged]),
    /compliance flags: discriminatory/,
  );
  const [approved] = await rowsAs<{ status: string; approved_by: string; last_confirmed_at: Date }>(
    db,
    admin,
    'select * from public.approve_deal($1, true)',
    [flagged],
  );
  assert.equal(approved.status, 'live');
  assert.equal(approved.approved_by, admin);
  assert.ok(Date.now() - approved.last_confirmed_at.getTime() < 60_000);
  const tonight = await rowsAs<{ deal_id: string }>(db, null, `select deal_id from public.deals_tonight('newcastle')`);
  assert.ok(tonight.some((r) => r.deal_id === flagged), 'approved every-night deal is listed tonight');

  const noVenue = (await db.query<{ id: string }>(
    `insert into public.deals (title, days_of_week, start_time) values ('No venue', '{1}', '18:00') returning id`,
  )).rows[0].id;
  await assert.rejects(rowsAs(db, admin, 'select * from public.approve_deal($1)', [noVenue]), /needs a venue/);
  await assert.rejects(
    rowsAs(db, admin, 'select * from public.approve_deal($1)', ['00000000-0000-4000-8000-000000000000']),
    /deal not found/,
  );
});

test('reject_deal: admins only, reason required', async () => {
  const draft = await insertDraft('venue_id', '$1');
  await assert.rejects(rowsAs(db, adult, `select * from public.reject_deal($1, 'nope')`, [draft]), /admins only/);
  await assert.rejects(rowsAs(db, admin, `select * from public.reject_deal($1, '  ')`, [draft]), /p_reason is required/);
  const [rejected] = await rowsAs<{ status: string; reject_reason: string }>(
    db,
    admin,
    `select * from public.reject_deal($1, 'Not a real offer')`,
    [draft],
  );
  assert.deepEqual([rejected.status, rejected.reject_reason], ['rejected', 'Not a real offer']);
});
