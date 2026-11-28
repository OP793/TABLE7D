// Societies, their events, and saved crawl plans: who can see and change what.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { PGlite } from '@electric-sql/pglite';
import { VENUE, as, createDb, createUser, rowsAs } from './helpers/db.ts';

let db: PGlite;
let owner: string;
let other: string;
let admin: string;
let anonymousUser: string;
let society: { id: string; slug: string };

type Society = { id: string; slug: string; name: string; verified: boolean; status: string; instagram_handle: string | null };
type Extra = { university?: string; description?: string; instagram?: string; website?: string; city?: string };

const register = (userId: string | null, name: string, extra: Extra = {}) =>
  rowsAs<Society>(db, userId, 'select * from public.register_society($1, $2, $3, $4, $5, $6)', [
    extra.city ?? 'newcastle', name, extra.university ?? null, extra.description ?? null,
    extra.instagram ?? null, extra.website ?? null,
  ]).then((rows) => rows[0]);

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

const addEvent = (userId: string | null, fields: Record<string, unknown>) => {
  const columns = Object.keys(fields);
  return rowsAs<{ id: string }>(
    db,
    userId,
    `insert into public.society_events (${columns.join(', ')})
     values (${columns.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(fields),
  ).then((rows) => rows[0]);
};

async function savedCrawl(createdBy: string, isPublic: boolean): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.pub_crawls (created_by, city_id, night_date, title, stops, generated_by, is_public)
     values ($1, 'newcastle', current_date, 'Test crawl', '[]', 'fallback', $2) returning id`,
    [createdBy, isPublic],
  );
  return rows[0].id;
}

before(async () => {
  db = await createDb();
  owner = await createUser(db, { adult: false });
  other = await createUser(db);
  admin = await createUser(db, { role: 'admin' });
  anonymousUser = await createUser(db, { anonymous: true, adult: false });
});

test('seed: two demo societies with upcoming events that anyone can see', async () => {
  const events = await rowsAs<{ title: string; society_name: string; venue_name: string | null }>(
    db,
    null,
    `select title, society_name, venue_name from public.upcoming_events('newcastle')`,
  );
  assert.deepEqual(events.map((e) => [e.title, e.society_name, e.venue_name]), [
    ['Games night', 'Demo Board Games Society', 'Lorem Ipsum Lounge'],
    ['Welcome social', 'Demo Board Games Society', 'The Test Pattern'],
    ['Coast walk and pub lunch', 'Demo Hiking Club', 'Sandbox Social'],
  ]);
});

test('anyone signed in (anonymous too) can register a society and becomes its owner', async () => {
  await assert.rejects(register(null, 'Nope Society'), /permission denied/);
  const created = await register(anonymousUser, 'Rock Climbing Society', {
    university: 'Newcastle University',
    instagram: '@ncl_climb',
    website: 'https://climb.example',
  });
  assert.equal(created.slug, 'rock-climbing-society');
  assert.equal(created.instagram_handle, 'ncl_climb');
  assert.deepEqual([created.verified, created.status], [false, 'active']);
  const roles = await rowsAs<{ role: string }>(db, anonymousUser, 'select role from public.society_members');
  assert.deepEqual(roles.map((r) => r.role), ['owner']);
  const visible = await rowsAs(db, null, 'select id from public.societies where id = $1', [created.id]);
  assert.equal(visible.length, 1, 'live straight away, marked unverified');
});

test('registration: unique slugs, clear errors, at most 3 per person', async () => {
  society = await register(owner, 'Rock Climbing Society');
  assert.equal(society.slug, 'rock-climbing-society-2');
  await assert.rejects(register(owner, ' x '), /2 to 80 characters/);
  await assert.rejects(register(owner, 'Web Society', { website: 'climb.example' }), /website must start/);
  await assert.rejects(register(owner, 'Gram Society', { instagram: 'bad handle!' }), /instagram must be a handle/);
  await assert.rejects(register(owner, 'Lost Society', { city: 'gotham' }), /unknown city/);
  await register(owner, 'Second Society');
  await register(owner, 'Third Society');
  await assert.rejects(register(owner, 'Fourth Society'), /at most 3 societies/);
});

test('owners edit their profile but cannot verify themselves; admins moderate', async () => {
  const [edited] = await rowsAs<{ description: string }>(
    db,
    owner,
    `update public.societies set description = 'We climb things' where id = $1 returning description`,
    [society.id],
  );
  assert.equal(edited.description, 'We climb things');
  await assert.rejects(
    rowsAs(db, owner, 'update public.societies set verified = true where id = $1', [society.id]),
    /permission denied/,
  );
  const byOther = await as(db, other, (tx) =>
    tx.query(`update public.societies set description = 'Hijacked' where id = $1`, [society.id]),
  );
  assert.equal(byOther.affectedRows, 0);
  await assert.rejects(
    rowsAs(db, owner, 'select * from public.moderate_society($1, true)', [society.id]),
    /admins only/,
  );
  const [verified] = await rowsAs<Society>(db, admin, 'select * from public.moderate_society($1, true)', [society.id]);
  assert.equal(verified.verified, true);

  await rowsAs(db, admin, `select * from public.moderate_society($1, null, 'hidden')`, [society.id]);
  assert.equal((await rowsAs(db, null, 'select id from public.societies where id = $1', [society.id])).length, 0);
  assert.equal((await rowsAs(db, owner, 'select id from public.societies where id = $1', [society.id])).length, 1);
  await rowsAs(db, admin, `select * from public.moderate_society($1, null, 'active')`, [society.id]);
});

test('only members add and edit events, and times are checked', async () => {
  const event = await addEvent(owner, { society_id: society.id, title: 'Bouldering social', starts_at: inHours(24) });
  assert.ok(event.id);
  await assert.rejects(addEvent(other, { society_id: society.id, title: 'Fake social', starts_at: inHours(24) }), /row-level security/);
  await assert.rejects(addEvent(null, { society_id: society.id, title: 'Anon social', starts_at: inHours(24) }), /permission denied/);
  await assert.rejects(
    addEvent(owner, { society_id: society.id, title: 'Yesterday', starts_at: inHours(-3) }),
    /between now and a year ahead/,
  );
  await assert.rejects(
    addEvent(owner, { society_id: society.id, title: 'Backwards', starts_at: inHours(24), ends_at: inHours(23) }),
    /check constraint/,
  );
  await assert.rejects(
    addEvent(owner, { society_id: society.id, title: 'Festival', starts_at: inHours(24), ends_at: inHours(24 * 5) }),
    /at most 3 days/,
  );
  const [cancelled] = await rowsAs<{ status: string }>(
    db,
    owner,
    `update public.society_events set status = 'cancelled' where id = $1 returning status`,
    [event.id],
  );
  assert.equal(cancelled.status, 'cancelled');
  const byOther = await as(db, other, (tx) =>
    tx.query(`update public.society_events set title = 'Hijacked' where id = $1`, [event.id]),
  );
  assert.equal(byOther.affectedRows, 0);
});

test('events of hidden societies and past events drop out of upcoming_events', async () => {
  await db.exec('alter table public.society_events disable trigger society_events_before_write');
  await db.query(
    `insert into public.society_events (society_id, title, starts_at) values ($1, 'Long gone', now() - interval '5 hours')`,
    [society.id],
  );
  await db.exec('alter table public.society_events enable trigger society_events_before_write');
  const titles = async () =>
    (await rowsAs<{ title: string }>(db, null, 'select title from public.upcoming_events($1, $2)', ['newcastle', society.id])).map(
      (e) => e.title,
    );
  assert.deepEqual(await titles(), ['Bouldering social']);
  await rowsAs(db, admin, `select * from public.moderate_society($1, null, 'hidden')`, [society.id]);
  assert.deepEqual(await titles(), []);
  await rowsAs(db, admin, `select * from public.moderate_society($1, null, 'active')`, [society.id]);
});

test('who runs a society stays private', async () => {
  await assert.rejects(rowsAs(db, null, 'select * from public.society_members'), /permission denied/);
  assert.equal((await rowsAs(db, other, 'select * from public.society_members')).length, 0);
  assert.ok((await rowsAs(db, admin, 'select * from public.society_members')).length >= 4);
});

test('pub_crawls: private to their creator until shared; only the edge function creates them', async () => {
  const crawl = await savedCrawl(owner, false);
  assert.equal((await rowsAs(db, other, 'select id from public.pub_crawls where id = $1', [crawl])).length, 0);
  assert.equal((await rowsAs(db, null, 'select id from public.pub_crawls where id = $1', [crawl])).length, 0);
  assert.equal((await rowsAs(db, owner, 'select id from public.pub_crawls where id = $1', [crawl])).length, 1);
  await assert.rejects(
    rowsAs(db, owner, `update public.pub_crawls set stops = '[{"fake": true}]' where id = $1`, [crawl]),
    /permission denied/,
  );
  const byOther = await as(db, other, (tx) => tx.query('update public.pub_crawls set is_public = true where id = $1', [crawl]));
  assert.equal(byOther.affectedRows, 0);
  await assert.rejects(
    rowsAs(db, owner, `insert into public.pub_crawls (title) values ('x')`),
    /permission denied/,
  );
  await rowsAs(db, owner, `update public.pub_crawls set is_public = true, title = 'Friday loop' where id = $1`, [crawl]);
  const shared = await rowsAs<{ title: string }>(db, null, 'select title from public.pub_crawls where id = $1', [crawl]);
  assert.deepEqual(shared.map((c) => c.title), ['Friday loop']);
});

test('events can only link a crawl that is already shared', async () => {
  const privateCrawl = await savedCrawl(owner, false);
  await assert.rejects(
    addEvent(owner, { society_id: society.id, title: 'Crawl night', starts_at: inHours(30), crawl_id: privateCrawl }),
    /row-level security/,
  );
  const sharedCrawl = await savedCrawl(owner, true);
  await addEvent(owner, {
    society_id: society.id, title: 'Crawl night', starts_at: inHours(30), crawl_id: sharedCrawl, venue_id: VENUE.placeholderArms,
  });
  const [event] = await rowsAs<{ crawl_id: string; venue_name: string }>(
    db,
    null,
    `select crawl_id, venue_name from public.upcoming_events('newcastle', $1) where title = 'Crawl night'`,
    [society.id],
  );
  assert.deepEqual([event.crawl_id, event.venue_name], [sharedCrawl, 'The Placeholder Arms']);
});
