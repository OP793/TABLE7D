// Shared bits for the scripts. They read .env (via node --env-file-if-exists) and run on your own
// machine only: some use the service role key, which must never reach a browser or the repo.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

export const DEMO_VENUE = { id: '0d000000-0000-4000-8000-000000000001', name: 'The Placeholder Arms' };

export function env(...names: string[]): Record<string, string> {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`Missing ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return Object.fromEntries(names.map((name) => [name, process.env[name] as string]));
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses RLS. Scripts only. */
export function serviceClient(): SupabaseClient {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY');
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, options);
}

/** What the front end uses: the public anon key, with RLS applied. */
export function anonClient(): SupabaseClient {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = env('SUPABASE_URL', 'SUPABASE_ANON_KEY');
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, options);
}

export const emailDomain = () => process.env.SEED_EMAIL_DOMAIN || 'demo.test';
