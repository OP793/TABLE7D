// extract-deal: a poster photo and/or post text -> draft deals for an admin to approve.
// POST, any signed-in user (anonymous sign-ins included). The function checks the JWT itself,
// so deploy it with --no-verify-jwt:  supabase functions deploy extract-deal --no-verify-jwt
//
// Secrets (supabase secrets set ...): ANTHROPIC_API_KEY, CLAUDE_MODEL (optional).
// SUPABASE_URL and SUPABASE_SECRET_KEYS (or legacy SUPABASE_SERVICE_ROLE_KEY) are provided by the platform.
import { DEFAULT_MODEL, HttpError } from './extract.ts';
import { handleRequest } from './handler.ts';
import type { Backend, VenueMatch } from './handler.ts';
import { anthropicFromEnv, modelError, modelName } from '../_shared/anthropic.ts';
import { serviceClient, userIdForToken } from '../_shared/supabase.ts';

const supabase = serviceClient();
const anthropic = anthropicFromEnv();

const backend: Backend = {
  userIdForToken: (token) => userIdForToken(supabase, token),

  async getCity(id) {
    const { data, error } = await supabase.from('cities').select('id, name, timezone, centre_lat, centre_lng').eq('id', id).maybeSingle();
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

  async requestVenue(cityId, venue, userId) {
    const { data, error } = await supabase.rpc('request_venue', {
      p_city: cityId,
      p_name: venue.name,
      p_user: userId,
      p_area: venue.area,
      p_lat: venue.lat,
      p_lng: venue.lng,
    });
    if (error) throw error;
    return data as string;
  },

  async insertDrafts(rows) {
    const { data, error } = await supabase.from('deals').insert(rows).select();
    if (error) throw error;
    return data ?? [];
  },

  async approveAdminDrafts(userId, dealIds) {
    const { data, error } = await supabase.rpc('approve_admin_drafts', { p_user: userId, p_deal_ids: dealIds });
    if (error) throw error;
    return (data as string[] | null) ?? [];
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
      throw modelError(error, 'The AI service could not read this. Try a clearer or smaller photo.');
    }
  },
};

Deno.serve((req) =>
  handleRequest(req, backend, {
    model: modelName(DEFAULT_MODEL),
    apiKeyConfigured: anthropic !== null,
  }),
);
