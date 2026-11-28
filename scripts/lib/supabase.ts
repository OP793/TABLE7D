// Shared bits for the scripts. They read .env (via node --env-file-if-exists) and run on your own
// machine only: some use the secret key, which must never reach a browser or the repo.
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

/** The first of these variables that is set: the new key name first, then its legacy fallback. */
export function envKey(preferred: string, legacy: string): string {
  const value = process.env[preferred] || process.env[legacy];
  if (!value) {
    console.error(`Missing ${preferred} (or legacy ${legacy}). Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

/** Secret key (sb_secret_…); the legacy service_role key works only while legacy keys are enabled. */
export const secretKey = () => envKey('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY');

/** Publishable key (sb_publishable_…); the legacy anon key works only while legacy keys are enabled. */
export const publishableKey = () => envKey('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY');

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses RLS. Scripts only. */
export function serviceClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL').SUPABASE_URL, secretKey(), options);
}

/** What the front end uses: the public publishable key, with RLS applied. */
export function anonClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL').SUPABASE_URL, publishableKey(), options);
}

export const emailDomain = () => process.env.SEED_EMAIL_DOMAIN || 'demo.test';
