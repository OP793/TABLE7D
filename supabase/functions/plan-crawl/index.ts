// plan-crawl: an AI-planned pub crawl through the deals on a night. POST, signed in + 18+.
// The function checks the JWT itself, so deploy it with --no-verify-jwt:
//   supabase functions deploy plan-crawl --no-verify-jwt --use-api
// Secrets: ANTHROPIC_API_KEY, CLAUDE_MODEL (optional). Without a key it still answers, using the
// simple non-AI planner.
import { DEFAULT_MODEL, HttpError } from '../_shared/common.ts';
import { anthropicFromEnv, modelError, modelName } from '../_shared/anthropic.ts';
import { serviceClient, userIdForToken } from '../_shared/supabase.ts';
import { handleCrawlRequest } from './handler.ts';
import type { CrawlBackend } from './handler.ts';
import type { Listing } from './crawl.ts';

const supabase = serviceClient();
const anthropic = anthropicFromEnv();

const backend: CrawlBackend = {
  userIdForToken: (token) => userIdForToken(supabase, token),

  async isAdult(userId) {
    const { data, error } = await supabase.from('profiles').select('confirmed_18_at').eq('id', userId).maybeSingle();
    if (error) throw error;
    return Boolean(data?.confirmed_18_at);
  },

  async getCity(id) {
    const { data, error } = await supabase.from('cities').select('id, name, timezone').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },

  async candidates(cityId, night) {
    const { data, error } = await supabase.rpc('crawl_candidates', { p_city: cityId, p_night: night });
    if (error) throw error;
    return (data as Listing[] | null) ?? [];
  },

  async claimRequest(userId) {
    const { data, error } = await supabase.rpc('claim_crawl_request', { p_user_id: userId });
    if (error?.code === 'PT429') {
      const retryAfter = /^\d+$/.test(error.details ?? '') ? error.details : '60';
      throw new HttpError(429, `Too many requests: ${error.message}.`, { 'Retry-After': retryAfter });
    }
    if (error) throw error;
    return data as string;
  },

  async callModel(request) {
    if (!anthropic) throw new HttpError(503, 'AI planning is not set up on the server.');
    try {
      return await anthropic.beta.messages.create(request);
    } catch (error) {
      throw modelError(error, 'The AI planner could not handle this request.');
    }
  },

  async saveCrawl(row) {
    const { data, error } = await supabase.from('pub_crawls').insert(row).select().single();
    if (error) throw error;
    return data;
  },

  async finishRequest(id, status, raw) {
    const { error } = await supabase.from('crawl_requests').update({ status, raw_response: raw }).eq('id', id);
    if (error) console.error('could not update crawl request', id, error);
  },
};

Deno.serve((req) =>
  handleCrawlRequest(req, backend, { model: modelName(DEFAULT_MODEL), apiKeyConfigured: anthropic !== null }),
);
