// Test harness: an in-process Postgres (PGlite) with a Supabase shim, every migration and the seed.
// `as()` runs SQL the way PostgREST does: in a transaction, as the anon or authenticated role,
// with JWT claims set, so RLS and grants behave as they will on the hosted project.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { Transaction } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const root = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

export const VENUE = {
  placeholderArms: '0d000000-0000-4000-8000-000000000001',
  loremIpsum: '0d000000-0000-4000-8000-000000000002',
  testPattern: '0d000000-0000-4000-8000-000000000003',
  sandboxSocial: '0d000000-0000-4000-8000-000000000004',
  dummyDataTap: '0d000000-0000-4000-8000-000000000005',
  stagingWharf: '0d000000-0000-4000-8000-000000000006',
} as const;

export async function createDb({ seed = true }: { seed?: boolean } = {}): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(read('tests/helpers/supabase-shim.sql'));
  const migrations = readdirSync(join(root, 'supabase/migrations'))
    .filter((file) => file.endsWith('.sql'))
    .sort();
  for (const file of migrations) {
    try {
      await db.exec(read(`supabase/migrations/${file}`));
    } catch (error) {
      throw new Error(`migration ${file} failed: ${(error as Error).message}`);
    }
  }
  if (seed) await db.exec(read('supabase/seed.sql'));
  return db;
}

type UserOptions = {
  role?: 'student' | 'venue_staff' | 'admin';
  adult?: boolean;
  anonymous?: boolean;
  staffOf?: string;
};

/** Creates an auth user (the signup trigger makes the profile), then sets role / 18+ / staff. */
export async function createUser(db: PGlite, options: UserOptions = {}): Promise<string> {
  const { role = 'student', adult = true, anonymous = false, staffOf } = options;
  const { rows } = await db.query<{ id: string }>(
    'insert into auth.users (is_anonymous) values ($1) returning id',
    [anonymous],
  );
  const id = rows[0].id;
  await db.query(
    `update public.profiles
        set role = $2::public.user_role,
            confirmed_18_at = case when $3::boolean then now() end
      where id = $1`,
    [id, role, adult],
  );
  if (staffOf) {
    await db.query('insert into public.venue_staff (user_id, venue_id) values ($1, $2)', [id, staffOf]);
  }
  return id;
}

/**
 * Runs `fn` as an API caller: `null` = not signed in (anon role), otherwise the user id
 * (authenticated role). Commits on success; rolls back and rethrows on error.
 */
export async function as<T>(
  db: PGlite,
  userId: string | null,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = userId ? { sub: userId, role: 'authenticated' } : { role: 'anon' };
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return fn(tx);
  });
}

/** Runs `fn` as the service role (what the edge function and scripts use). */
export async function asServiceRole<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: 'service_role' })]);
    await tx.exec('set local role service_role');
    return fn(tx);
  });
}

/** Shorthand: run one query as a caller and return its rows. */
export async function rowsAs<R = Record<string, unknown>>(
  db: PGlite,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<R[]> {
  return as(db, userId, async (tx) => (await tx.query<R>(sql, params)).rows);
}
