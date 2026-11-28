// Creates (or resets) the three demo accounts on the project in .env and prints their logins:
//   admin@<domain>    admin
//   staff@<domain>    venue staff of The Placeholder Arms (demo venue from seed.sql)
//   student@<domain>  student, 18+ already confirmed
// Passwords are random and change on every run; nothing is written to disk.
// Run on your own machine only (service role):  npm run seed:users
// If the project rejects the default domain (demo.test), set SEED_EMAIL_DOMAIN in .env.
import { randomBytes } from 'node:crypto';
import type { User } from '@supabase/supabase-js';
import { DEMO_VENUE, emailDomain, env, serviceClient } from './lib/supabase.ts';

const service = serviceClient();

const ACCOUNTS = [
  { name: 'admin', role: 'admin', staffOf: null, note: 'approves deals' },
  { name: 'staff', role: 'venue_staff', staffOf: DEMO_VENUE.id, note: `staff of ${DEMO_VENUE.name}` },
  { name: 'student', role: 'student', staffOf: null, note: '18+ confirmed' },
] as const;

async function findUser(email: string): Promise<User | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((user) => user.email?.toLowerCase() === email);
    if (hit || data.users.length < 200) return hit ?? null;
  }
  return null;
}

async function main() {
  const { data: venue, error: venueError } = await service.from('venues').select('id').eq('id', DEMO_VENUE.id).maybeSingle();
  if (venueError) throw venueError;
  if (!venue) throw new Error('Demo venues are missing: load supabase/seed.sql first (see docs/api.md).');

  const rows: string[][] = [];
  for (const account of ACCOUNTS) {
    const email = `${account.name}@${emailDomain()}`;
    const password = randomBytes(12).toString('base64url');
    let user = await findUser(email);
    if (user) {
      const { error } = await service.auth.admin.updateUserById(user.id, { password, email_confirm: true });
      if (error) throw error;
    } else {
      const { data, error } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: `Demo ${account.name}` },
      });
      if (error || !data.user) {
        throw new Error(`Could not create ${email}: ${error?.message}. Try another SEED_EMAIL_DOMAIN in .env.`);
      }
      user = data.user;
    }

    const { error: profileError } = await service.from('profiles').upsert({
      id: user.id,
      display_name: `Demo ${account.name}`,
      role: account.role,
      confirmed_18_at: new Date().toISOString(),
    });
    if (profileError) throw profileError;
    if (account.staffOf) {
      const { error } = await service.from('venue_staff').upsert({ user_id: user.id, venue_id: account.staffOf });
      if (error) throw error;
    }
    rows.push([account.name, email, password, account.note]);
  }

  console.log(`\nDemo accounts on ${env('SUPABASE_URL').SUPABASE_URL} (new passwords every run):\n`);
  const width = (i: number) => Math.max(...rows.map((row) => row[i].length));
  for (const row of rows) console.log('  ' + row.map((cell, i) => (i < 3 ? cell.padEnd(width(i)) : cell)).join('   '));
  console.log('\nShare these only with the team. Re-run to rotate them.\n');
}

main().catch((error) => {
  console.error('seed-users failed:', error.message ?? error);
  process.exit(1);
});
