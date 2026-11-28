// Service-role Supabase client shared by the edge functions (Deno side only).
// Uses the project's secret API key (sb_secret_…, injected as SUPABASE_SECRET_KEYS), falling back
// to the legacy SUPABASE_SERVICE_ROLE_KEY only while legacy keys are still enabled.
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/** SUPABASE_SECRET_KEYS is a JSON object of named secret keys, e.g. {"default": "sb_secret_…"}. */
export function secretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS') ?? '';
  if (raw.startsWith('sb_secret_')) return raw;
  if (raw) {
    try {
      const keys = JSON.parse(raw) as Record<string, unknown>;
      const key = keys.default ?? Object.values(keys)[0];
      if (typeof key === 'string' && key) return key;
    } catch {
      console.error('SUPABASE_SECRET_KEYS is not valid JSON; falling back to SUPABASE_SERVICE_ROLE_KEY');
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** The user id for a valid access token (anonymous sign-ins included), else null. */
export async function userIdForToken(supabase: SupabaseClient, token: string): Promise<string | null> {
  const { data, error } = await supabase.auth.getUser(token);
  return error || !data.user ? null : data.user.id;
}
