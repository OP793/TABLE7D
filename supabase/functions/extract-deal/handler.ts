// Request flow for extract-deal. Everything outside this file comes in through `Backend`, so the
// flow can be tested with fakes (tests/extract-handler.test.ts); index.ts wires the real clients.
import {
  HttpError,
  MAX_IMAGE_BYTES,
  buildModelRequest,
  distanceKm,
  localDate,
  nightDate,
  parseInput,
  readToolCall,
  sanitiseExtraction,
  sniffImageType,
  toBase64,
  toDealRow,
} from './extract.ts';
import type { DealRow, ModelMessage, ModelRequest, NewVenueInput, PosterImage } from './extract.ts';
import { CORS_HEADERS, bearerToken, json, readJson } from '../_shared/common.ts';

export type City = { id: string; name: string; timezone: string; centre_lat: number; centre_lng: number };

/** New venues must be pinned within this distance of the city centre. */
export const MAX_NEW_VENUE_KM = 25;
export type Venue = { id: string; name: string; city_id: string };
export type VenueMatch = { venue_id: string; venue_name: string; similarity: number };

export interface Backend {
  /** The user id for a valid access token (anonymous sign-ins included), else null. */
  userIdForToken(token: string): Promise<string | null>;
  getCity(id: string): Promise<City | null>;
  getVenue(id: string): Promise<Venue | null>;
  /** Applies the rate limit and records the job. Throws HttpError(429) when over the limit. */
  claimJob(userId: string, imagePath: string | null): Promise<string>;
  /** Poster bytes from the private bucket (service role), or null if there is no such file. */
  downloadPoster(path: string): Promise<Uint8Array | null>;
  matchVenue(cityId: string, name: string): Promise<VenueMatch | null>;
  /**
   * The pending request for a venue we don't have (shared by everyone who names it), or a new
   * one. It becomes a real venue when an admin approves a deal there.
   */
  requestVenue(cityId: string, venue: NewVenueInput, userId: string): Promise<string>;
  insertDrafts(rows: DealRow[]): Promise<Record<string, unknown>[]>;
  /**
   * Admins skip the queue: approves the caller's complete, unflagged drafts if the caller is an
   * admin (approve_admin_drafts), and returns the ids that went live. Does nothing for others.
   */
  approveAdminDrafts(userId: string, dealIds: string[]): Promise<string[]>;
  finishJob(jobId: string, status: 'succeeded' | 'failed', raw: unknown): Promise<void>;
  /** Calls the model. API failures come back as HttpError. */
  callModel(request: ModelRequest): Promise<ModelMessage>;
}

export type HandlerConfig = { model: string; apiKeyConfigured: boolean; now?: () => Date };

export async function handleRequest(req: Request, backend: Backend, config: HandlerConfig): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });

  const job: { id: string | null } = { id: null };
  try {
    return json(200, await extract(req, backend, config, job));
  } catch (error) {
    const failure = error instanceof HttpError ? error : new HttpError(500, 'Something went wrong. Try again.');
    if (failure.status >= 500) console.error('extract-deal failed:', error);
    if (job.id) {
      await backend
        .finishJob(job.id, 'failed', { error: failure.message, status: failure.status })
        .catch((e) => console.error('could not record the failed job:', e));
    }
    return json(failure.status, { error: failure.message }, failure.headers);
  }
}

async function extract(req: Request, backend: Backend, config: HandlerConfig, job: { id: string | null }) {
  // 1. Who is calling? Any signed-in user, including anonymous sign-ins.
  const token = bearerToken(req);
  if (!token) throw new HttpError(401, 'Sign in first (send Authorization: Bearer <access token>).');
  const userId = await backend.userIdForToken(token);
  if (!userId) throw new HttpError(401, 'Your session is invalid or has expired. Sign in again.');

  // 2. What do they want?
  const input = parseInput(await readJson(req), userId);
  const city = await backend.getCity(input.city_id);
  if (!city) throw new HttpError(404, `Unknown city: ${input.city_id}`);
  const chosenVenue = input.venue_id ? await backend.getVenue(input.venue_id) : null;
  if (input.venue_id && (!chosenVenue || chosenVenue.city_id !== city.id)) {
    throw new HttpError(404, 'venue_id is not a venue in this city.');
  }
  const newVenue = input.new_venue;
  if (newVenue && newVenue.lat !== null && newVenue.lng !== null && distanceKm(city.centre_lat, city.centre_lng, newVenue.lat, newVenue.lng) > MAX_NEW_VENUE_KM) {
    throw new HttpError(400, `That map pin is too far from ${city.name}. Put it on the venue.`);
  }
  if (!config.apiKeyConfigured) throw new HttpError(503, 'Poster reading is not set up on the server yet.');

  // 3. Rate limit (20 per user per hour). Every call from here on counts.
  job.id = await backend.claimJob(userId, input.image_path);
  const jobId = job.id;

  // 4. The poster, read with the service role from the private bucket.
  let image: PosterImage | null = null;
  if (input.image_path) {
    const bytes = await backend.downloadPoster(input.image_path);
    if (!bytes) throw new HttpError(404, 'Poster not found. Upload it to the posters bucket first.');
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new HttpError(413, 'Image too large: 5 MB max. Downscale to about 1600 px on the long edge.');
    }
    const mediaType = sniffImageType(bytes);
    if (!mediaType) throw new HttpError(415, 'Unsupported image: send a JPEG, PNG or WebP.');
    image = { mediaType, data: toBase64(bytes) };
  }

  // 5. The model. Poster and post text go in as untrusted data; a strict tool shapes the answer.
  const now = (config.now ?? (() => new Date()))();
  const night = nightDate(city.timezone, now);
  const message = await backend.callModel(
    buildModelRequest({
      model: config.model,
      cityName: city.name,
      today: localDate(city.timezone, now),
      image,
      postText: input.post_text,
    }),
  );
  const toolInput = readToolCall(message);
  const extraction = sanitiseExtraction(toolInput, { postText: input.post_text, nightDate: night });

  // 6. Which venue is it? The one the student picked; else the name they typed or, failing that,
  // the name read off the poster, matched against our venues. A name we don't recognise becomes a
  // venue request, which an admin turns into a venue by approving the deal.
  let venueMatch: VenueMatch | null = chosenVenue
    ? { venue_id: chosenVenue.id, venue_name: chosenVenue.name, similarity: 1 }
    : null;
  const readName = newVenue?.name ?? extraction.venueName;
  if (!venueMatch && readName) venueMatch = await backend.matchVenue(city.id, readName);
  // Posters often add the street ("Spy Bar, Osborne Road"), which pulls the similarity under the
  // threshold, so try again with just the part before a comma, bracket or dash.
  const shortName = readName?.split(/\s*[,(|]\s*|\s+[-–—]\s+/)[0].trim() ?? null;
  if (!venueMatch && shortName && shortName !== readName) venueMatch = await backend.matchVenue(city.id, shortName);

  const warnings = [...extraction.warnings];
  let requested: NewVenueInput | null = null;
  let venueRequestId: string | null = null;
  if (!venueMatch && extraction.deals.length > 0) {
    if (newVenue) {
      requested = newVenue;
    } else if (shortName && shortName.length >= 2) {
      requested = { name: shortName, area: null, lat: null, lng: null };
    }
    if (requested) {
      venueRequestId = await backend.requestVenue(city.id, requested, userId);
      warnings.push(`"${requested.name}" is a new venue in ${city.name}. It is added when an admin approves the deal.`);
    } else {
      warnings.push('The venue name could not be read. An admin needs to set venue_id on these drafts.');
    }
  }

  // 7. Drafts: always status 'draft', owned by the caller, linked to this job (and to the venue
  // request, if the venue is new).
  const rows = extraction.deals.map((deal) =>
    toDealRow(deal, {
      venueId: venueMatch?.venue_id ?? null,
      venueRequestId,
      userId,
      imagePath: input.image_path,
      jobId,
      nightDate: night,
    }),
  );
  const inserted = rows.length > 0 ? await backend.insertDrafts(rows) : [];
  // 8. An admin's deals go live straight away (the same checks as approving by hand). Flagged or
  // incomplete ones still wait in the queue. A failure here leaves them all in the queue.
  const approved = new Set(
    inserted.length > 0
      ? await backend
          .approveAdminDrafts(userId, inserted.map((row) => String(row.id)))
          .catch((e) => {
            console.error('could not approve admin drafts:', e);
            return [] as string[];
          })
      : [],
  );
  const drafts = inserted.map((row, i) => ({
    ...row,
    ...(approved.has(String(row.id)) ? { status: 'live' } : {}),
    confidence: extraction.deals[i]?.confidence ?? null,
    conditions: extraction.deals[i]?.conditions ?? null,
  }));

  await backend.finishJob(jobId, 'succeeded', {
    model: message.model,
    stop_reason: message.stop_reason,
    usage: message.usage,
    output: toolInput,
    warnings,
    venue_match: venueMatch,
    venue_request_id: venueRequestId,
    draft_ids: inserted.map((row) => row.id),
    approved_ids: [...approved],
  });

  return {
    job_id: jobId,
    venue_name: extraction.venueName,
    venue_match: venueMatch,
    new_venue: venueRequestId && requested ? { name: requested.name, area: requested.area } : null,
    drafts,
    /** How many of the drafts went live straight away because an admin added them. */
    approved: approved.size,
    notes: extraction.notes,
    warnings,
  };
}
