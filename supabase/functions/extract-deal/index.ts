// extract-deal: a poster photo and/or post text -> draft deals for an admin to approve.
// POST, any signed-in user (anonymous sign-ins included). The function checks the JWT itself,
// so deploy it with --no-verify-jwt:  supabase functions deploy extract-deal --no-verify-jwt
//
// Secrets (supabase secrets set ...): ANTHROPIC_API_KEY, CLAUDE_MODEL (optional).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by the platform.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_MODEL, HttpError } from './extract.ts';
import { handleRequest } from './handler.ts';
import type { Backend, VenueMatch } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';

const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const apiKey = env('ANTHROPIC_API_KEY');
const anthropic = apiKey ? new Anthropic({ apiKey, timeout: 50_000, maxRetries: 1 }) : null;

function modelError(error: unknown): HttpError {
  console.error('Anthropic API error:', error);
  if (error instanceof Anthropic.RateLimitError) {
    return new HttpError(503, 'The AI service is busy. Try again in a minute.', { 'Retry-After': '60' });
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new HttpError(504, 'The AI service took too long. Try again.');
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new HttpError(422, 'The AI service could not read this. Try a clearer or smaller photo.');
  }
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new HttpError(503, 'Poster reading is misconfigured on the server.');
  }
  if (error instanceof Anthropic.APIError) return new HttpError(502, 'The AI service had a problem. Try again.');
  return new HttpError(502, 'Could not reach the AI service. Try again.');
}

const backend: Backend = {
  async userIdForToken(token) {
    const { data, error } = await supabase.auth.getUser(token);
    return error || !data.user ? null : data.user.id;
  },

  async getCity(id) {
    const { data, error } = await supabase.from('cities').select('id, name, timezone').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },

  async getVenue(id) {
    const { data, error } = await supabase.from('venues').select('id, name, city_id').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },

  async claimJob(userId, imagePath) {
    const { data, error } = await supabase.rpc('claim_extraction_job', {
      p_user_id: userId,
      p_image_path: imagePath,
    });
    if (error?.code === 'PT429') {
      const retryAfter = /^\d+$/.test(error.details ?? '') ? error.details : '60';
      throw new HttpError(429, `Too many requests: ${error.message}.`, { 'Retry-After': retryAfter });
    }
    if (error) throw error;
    return data as string;
  },

  async downloadPoster(path) {
    const { data, error } = await supabase.storage.from('posters').download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  },

  async matchVenue(cityId, name) {
    const { data, error } = await supabase.rpc('match_venue', { p_city: cityId, p_name: name });
    if (error) throw error;
    return ((data as VenueMatch[] | null) ?? [])[0] ?? null;
  },

  async insertDrafts(rows) {
    const { data, error } = await supabase.from('deals').insert(rows).select();
    if (error) throw error;
    return data ?? [];
  },

  async finishJob(jobId, status, raw) {
    const { error } = await supabase.from('extraction_jobs').update({ status, raw_response: raw }).eq('id', jobId);
    if (error) console.error('could not update extraction job', jobId, error);
  },

  async callModel(request) {
    if (!anthropic) throw new HttpError(503, 'Poster reading is not set up on the server yet.');
    try {
      return await anthropic.beta.messages.create(request);
    } catch (error) {
      throw modelError(error);
    }
  },
};

Deno.serve((req) =>
  handleRequest(req, backend, {
    model: env('CLAUDE_MODEL') || DEFAULT_MODEL,
    apiKeyConfigured: anthropic !== null,
  }),
);
