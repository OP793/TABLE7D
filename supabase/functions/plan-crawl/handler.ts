// Request flow for plan-crawl. Everything outside this file comes in through `CrawlBackend`, so the
// flow can be tested with fakes (tests/crawl-handler.test.ts); index.ts wires the real clients.
import {
  CORS_HEADERS,
  HttpError,
  addDays,
  bearerToken,
  clockTime,
  json,
  localTime,
  nightDate,
  nightSeconds,
  readJson,
  weekdayName,
} from '../_shared/common.ts';
import {
  SAFETY_TIPS,
  bestRoutes,
  buildCrawlRequest,
  defaultTitle,
  estimatedSpend,
  greedyChoices,
  parseCrawlInput,
  pickCandidates,
  readCrawlCall,
  routeScore,
  scheduleRoute,
} from './crawl.ts';
import type { Listing, ModelMessage, ModelRequest, PlannedStop } from './crawl.ts';

export type City = { id: string; name: string; timezone: string };

export type CrawlRow = {
  created_by: string;
  city_id: string;
  night_date: string;
  title: string;
  summary: string | null;
  stops: PlannedStop[];
  safety_tips: string[];
  preferences: Record<string, unknown>;
  generated_by: 'ai' | 'fallback';
  is_public: false;
};

export interface CrawlBackend {
  /** The user id for a valid access token (anonymous sign-ins included), else null. */
  userIdForToken(token: string): Promise<string | null>;
  /** Has this user confirmed they are 18+? */
  isAdult(userId: string): Promise<boolean>;
  getCity(id: string): Promise<City | null>;
  /** crawl_candidates: the night's live, fresh, unflagged deals with coordinates. */
  candidates(cityId: string, night: string): Promise<Listing[]>;
  /** Applies the rate limit and records the request. Throws HttpError(429) when over the limit. */
  claimRequest(userId: string): Promise<string>;
  /** Calls the model. API failures come back as HttpError. */
  callModel(request: ModelRequest): Promise<ModelMessage>;
  saveCrawl(row: CrawlRow): Promise<Record<string, unknown>>;
  finishRequest(id: string, status: 'succeeded' | 'failed', raw: unknown): Promise<void>;
}

export type CrawlConfig = { model: string; apiKeyConfigured: boolean; now?: () => Date };

export async function handleCrawlRequest(req: Request, backend: CrawlBackend, config: CrawlConfig): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });

  const job: { id: string | null } = { id: null };
  try {
    return json(200, await plan(req, backend, config, job));
  } catch (error) {
    const failure = error instanceof HttpError ? error : new HttpError(500, 'Something went wrong. Try again.');
    if (failure.status >= 500) console.error('plan-crawl failed:', error);
    if (job.id) {
      await backend
        .finishRequest(job.id, 'failed', { error: failure.message, status: failure.status })
        .catch((e) => console.error('could not record the failed request:', e));
    }
    return json(failure.status, { error: failure.message }, failure.headers);
  }
}

async function plan(req: Request, backend: CrawlBackend, config: CrawlConfig, job: { id: string | null }) {
  // 1. Signed in (anonymous is fine) and confirmed 18+.
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'Sign in first (send Authorization: Bearer <access token>).');
  const userId = await backend.userIdForToken(token);
  if (!userId) throw new HttpError(401, 'Your session is invalid or has expired. Sign in again.');
  if (!(await backend.isAdult(userId))) throw new HttpError(403, 'Confirm you are 18+ first.');

  // 2. Which night, from when?
  const input = parseCrawlInput(await readJson(req));
  const city = await backend.getCity(input.city_id);
  if (!city) throw new HttpError(404, `Unknown city: ${input.city_id}`);
  const now = (config.now ?? (() => new Date()))();
  const tonight = nightDate(city.timezone, now);
  const night = input.night ?? tonight;
  if (night < tonight || night > addDays(tonight, 13)) {
    throw new HttpError(400, 'night must be tonight or within the next two weeks.');
  }
  const warnings: string[] = [];
  let startSecs = nightSeconds(input.start_time);
  if (night === tonight) {
    const nowSecs = nightSeconds(localTime(city.timezone, now));
    if (startSecs < nowSecs) {
      startSecs = Math.ceil(nowSecs / 300) * 300;
      warnings.push(`Starting at ${clockTime(startSecs)} because ${input.start_time} has already passed.`);
    }
  }

  // 3. What's on? Checked before the rate limit, so an empty night costs nothing.
  const candidates = pickCandidates(await backend.candidates(city.id, night), input, startSecs);
  if (new Set(candidates.map((c) => c.venue_id)).size < 2) {
    throw new HttpError(
      422,
      `There aren't enough deals on ${weekdayName(night)} night after ${clockTime(startSecs)} to plan a crawl.`,
    );
  }

  // 4. Rate limit (10 per user per hour). Every call from here on counts.
  job.id = await backend.claimRequest(userId);
  const requestId = job.id;

  // 5. Search every workable order for the best routes, then let the model pick one and write
  //    the notes. The server checks the model's route and sets every time; if the model is
  //    unavailable or its route is clearly worse than the best one, the best route is used.
  const best = bestRoutes(candidates, input, startSecs);
  const bestRoute = best.length ? scheduleRoute(best[0], candidates, input, startSecs) : null;
  let generatedBy: 'ai' | 'fallback' = 'fallback';
  let title = '';
  let summary = '';
  let route: ReturnType<typeof scheduleRoute> | null = null;
  let aiProblem: string | null = null;
  let modelUsage: { model: string; usage: unknown } | null = null;
  if (config.apiKeyConfigured) {
    try {
      const message = await backend.callModel(
        buildCrawlRequest({ model: config.model, cityName: city.name, night, startSecs, input, candidates, suggested: best }),
      );
      modelUsage = { model: message.model, usage: message.usage }; // token counts, for cost tracking
      const answer = readCrawlCall(message);
      const scheduled = scheduleRoute(answer.choices, candidates, input, startSecs);
      const worse =
        bestRoute !== null &&
        bestRoute.stops.length >= 2 &&
        routeScore(scheduled.stops, input, startSecs) > routeScore(bestRoute.stops, input, startSecs) + 20;
      if (scheduled.stops.length >= 2 && !worse) {
        generatedBy = 'ai';
        title = answer.title;
        summary = answer.summary;
        route = scheduled;
        warnings.push(...answer.warnings);
      } else if (worse && bestRoute && scheduled.stops.length >= 2) {
        // Keep the model's notes for any stops the two routes share.
        const notes = new Map(scheduled.stops.map((stop) => [stop.deal_id, stop.note]));
        generatedBy = 'ai';
        route = { ...bestRoute, stops: bestRoute.stops.map((stop) => ({ ...stop, note: notes.get(stop.deal_id) ?? stop.note })) };
        aiProblem = 'replaced the AI route with a shorter one';
      } else {
        aiProblem = "the AI route didn't fit the deals on the night";
      }
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('plan-crawl AI step failed:', error);
      aiProblem = error instanceof HttpError ? error.message : 'the AI planner failed';
    }
  } else {
    aiProblem = 'AI planning is not set up on the server';
  }
  if (!route) {
    warnings.push(`Used the simple planner: ${(aiProblem ?? '').replace(/\.$/, '')}.`);
    route = bestRoute ?? scheduleRoute(greedyChoices(candidates, input, startSecs), candidates, input, startSecs);
  }
  if (route.stops.length < 2) {
    throw new HttpError(422, `Couldn't fit two stops on ${weekdayName(night)} night from ${clockTime(startSecs)}. Try an earlier start.`);
  }
  warnings.push(...route.warnings);
  const spend = estimatedSpend(route.stops);
  if (input.budget_pence !== null && spend > input.budget_pence) {
    warnings.push(`One deal at each stop comes to about £${(spend / 100).toFixed(2)}, over your budget.`);
  }

  // 6. Save it, private to the caller until they share it.
  const crawl = await backend.saveCrawl({
    created_by: userId,
    city_id: city.id,
    night_date: night,
    title: title || defaultTitle(route.stops, night),
    summary: summary || null,
    stops: route.stops,
    safety_tips: SAFETY_TIPS,
    preferences: { ...input, start_time: clockTime(startSecs) },
    generated_by: generatedBy,
    is_public: false,
  });
  await backend.finishRequest(requestId, 'succeeded', {
    generated_by: generatedBy,
    model: modelUsage?.model ?? null,
    usage: modelUsage?.usage ?? null,
    ai_problem: aiProblem,
    candidates: candidates.length,
    stops: route.stops.map((s) => s.deal_id),
    warnings,
  });
  return { crawl, estimated_spend_pence: spend, warnings: [...new Set(warnings)] };
}
