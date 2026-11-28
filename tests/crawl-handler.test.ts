// plan-crawl request flow with a fake backend: auth, 18+, limits, AI path, fallback and saving.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCrawlRequest } from '../supabase/functions/plan-crawl/handler.ts';
import type { CrawlBackend, CrawlConfig, CrawlRow } from '../supabase/functions/plan-crawl/handler.ts';
import { SAFETY_TIPS } from '../supabase/functions/plan-crawl/crawl.ts';
import type { Listing, ModelMessage, ModelRequest } from '../supabase/functions/plan-crawl/crawl.ts';
import { HttpError } from '../supabase/functions/_shared/common.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const SATURDAY_7PM = new Date('2026-11-28T19:00:00Z'); // London is on GMT in November

const listing = (venue: string, area: string, lat: number, lng: number, fields: Partial<Listing> = {}): Listing => ({
  deal_id: `deal-${venue}`,
  venue_id: `venue-${venue}`,
  venue_name: venue,
  area,
  lat,
  lng,
  title: `${venue} special`,
  category: 'drinks',
  price_pence: 300,
  start_time: '18:00:00',
  end_time: '23:00:00',
  ...fields,
});

const LISTINGS = [
  listing('Arms', 'Town', 54.9741, -1.6147),
  listing('Lounge', 'Town', 54.9706, -1.6159, { start_time: '21:00:00', end_time: '01:00:00', price_pence: 500 }),
  listing('Wharf', 'Quayside', 54.9688, -1.6016, { start_time: '22:00:00', category: 'entry' }),
];

/** Finds a venue's key (D1, D2…) in the candidate list sent to the model. */
const keyFor = (request: ModelRequest, venue: string) =>
  new RegExp(`^(D\\d+) \\| ${venue} \\|`, 'm').exec(request.messages[0].content as string)![1];

const crawlAnswer = (stops: { key: string; stay: number; note: string }[], title = 'Town to the Quayside') =>
  ({
    model: 'claude-sonnet-5-5',
    stop_reason: 'tool_use',
    content: [
      {
        type: 'tool_use', id: 'toolu_1', name: 'record_crawl',
        input: { title, summary: 'Three easy stops.', stops: stops.map((s) => ({ deal_key: s.key, stay_minutes: s.stay, note: s.note })) },
      },
    ],
    usage: { input_tokens: 1400, output_tokens: 900 },
  }) as unknown as ModelMessage;

function fake(overrides: Partial<CrawlBackend> = {}) {
  const calls = { claims: 0, models: 0, saved: [] as CrawlRow[], finished: [] as { status: string; raw: any }[] };
  const backend: CrawlBackend = {
    userIdForToken: async (token) => (token === 'good-token' ? USER : null),
    isAdult: async () => true,
    getCity: async (id) => (id === 'newcastle' ? { id, name: 'Newcastle', timezone: 'Europe/London' } : null),
    candidates: async () => LISTINGS,
    claimRequest: async () => {
      calls.claims++;
      return 'request-1';
    },
    callModel: async (request) => {
      calls.models++;
      return crawlAnswer([
        { key: keyFor(request, 'Arms'), stay: 45, note: 'Ease in with a cheap round.' },
        { key: keyFor(request, 'Lounge'), stay: 60, note: 'Cocktails when the deal starts.' },
        { key: keyFor(request, 'Wharf'), stay: 45, note: 'Finish by the river.' },
      ]);
    },
    saveCrawl: async (row) => {
      calls.saved.push(row);
      return { id: 'crawl-1', ...row };
    },
    finishRequest: async (_id, status, raw) => {
      calls.finished.push({ status, raw });
    },
    ...overrides,
  };
  return { backend, calls };
}

const config: CrawlConfig = { model: 'claude-sonnet-5-5', apiKeyConfigured: true, now: () => SATURDAY_7PM };
const post = (body: unknown, token: string | null = 'good-token') =>
  new Request('http://localhost/plan-crawl', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const ask = { city_id: 'newcastle', start_time: '20:00', stops: 3 };

test('signed in and 18+ only; nothing is counted before that', async () => {
  const { backend, calls } = fake({ isAdult: async () => false });
  assert.equal((await handleCrawlRequest(post(ask, null), backend, config)).status, 401);
  const notAdult = await handleCrawlRequest(post(ask), backend, config);
  assert.equal(notAdult.status, 403);
  assert.match((await notAdult.json()).error, /18\+/);
  assert.equal(calls.claims, 0);
});

test('night must be tonight or the next two weeks; empty nights fail before the rate limit', async () => {
  const { backend, calls } = fake();
  assert.equal((await handleCrawlRequest(post({ ...ask, night: '2026-11-27' }), backend, config)).status, 400);
  assert.equal((await handleCrawlRequest(post({ ...ask, night: '2026-12-12' }), backend, config)).status, 400);
  const quiet = fake({ candidates: async () => [LISTINGS[0]] });
  const res = await handleCrawlRequest(post(ask), quiet.backend, config);
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /aren't enough deals on Saturday night/);
  assert.equal(calls.claims + quiet.calls.claims, 0);
});

test('429 with Retry-After when over the limit', async () => {
  const { backend } = fake({
    claimRequest: async () => {
      throw new HttpError(429, 'Too many requests: rate limit: 10 crawl plans per hour.', { 'Retry-After': '300' });
    },
  });
  const res = await handleCrawlRequest(post(ask), backend, config);
  assert.deepEqual([res.status, res.headers.get('Retry-After')], [429, '300']);
});

test('AI plan: the model picks the order, the server sets the times, the crawl is saved privately', async () => {
  const { backend, calls } = fake();
  const res = await handleCrawlRequest(post(ask), backend, config);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.crawl.id, 'crawl-1');
  assert.equal(body.crawl.generated_by, 'ai');
  assert.equal(body.crawl.title, 'Town to the Quayside');
  assert.equal(body.crawl.is_public, false);
  assert.equal(body.crawl.created_by, USER);
  assert.equal(body.crawl.night_date, '2026-11-28');
  assert.deepEqual(body.crawl.safety_tips, SAFETY_TIPS);
  assert.deepEqual(
    body.crawl.stops.map((s: { venue_name: string; arrive: string; leave: string }) => [s.venue_name, s.arrive, s.leave]).slice(0, 2),
    [['Arms', '20:00', '20:45'], ['Lounge', '21:00', '22:00']],
  );
  assert.equal(body.crawl.stops.length, 3);
  assert.equal(body.estimated_spend_pence, 1100);
  assert.deepEqual(body.warnings, []);
  assert.deepEqual(calls.finished.map((f) => [f.status, f.raw.generated_by]), [['succeeded', 'ai']]);
  assert.deepEqual(calls.finished[0].raw.usage, { input_tokens: 1400, output_tokens: 900 }, 'token usage is logged');
  assert.equal(calls.finished[0].raw.model, 'claude-sonnet-5-5');
});

test('if the AI is unavailable, the simple planner still makes a crawl', async () => {
  const { backend, calls } = fake({
    callModel: async () => {
      throw new HttpError(503, 'The AI service is busy. Try again in a minute.');
    },
  });
  const body = await (await handleCrawlRequest(post(ask), backend, config)).json();
  assert.equal(body.crawl.generated_by, 'fallback');
  assert.ok(body.crawl.stops.length >= 2);
  assert.match(body.warnings[0], /Used the simple planner: The AI service is busy/);
  assert.match(body.crawl.title, /^Saturday night around /);
  assert.deepEqual(calls.finished.map((f) => f.status), ['succeeded']);

  const noKey = fake();
  const keyless = await (await handleCrawlRequest(post(ask), noKey.backend, { ...config, apiKeyConfigured: false })).json();
  assert.equal(keyless.crawl.generated_by, 'fallback');
  assert.equal(noKey.calls.models, 0);
});

test("an AI route that doesn't fit the night is replaced", async () => {
  const { backend } = fake({
    callModel: async (request) =>
      crawlAnswer([
        { key: keyFor(request, 'Wharf'), stay: 45, note: '' },
        { key: keyFor(request, 'Wharf'), stay: 45, note: '' },
      ]),
  });
  const body = await (await handleCrawlRequest(post(ask), backend, config)).json();
  assert.equal(body.crawl.generated_by, 'fallback');
  assert.ok(body.warnings.some((w: string) => /didn't fit/.test(w)));
});

test('a start time that has passed tonight moves to now', async () => {
  const { backend } = fake();
  const late = { ...config, now: () => new Date('2026-11-28T21:07:00Z') };
  const body = await (await handleCrawlRequest(post(ask), backend, late)).json();
  assert.ok(body.warnings.some((w: string) => /Starting at 21:10 because 20:00 has already passed/.test(w)));
  assert.ok(body.crawl.stops.every((s: { arrive: string }) => s.arrive >= '21:10'));
  assert.equal(body.crawl.preferences.start_time, '21:10');
});

test('unexpected failures return a generic 500 and mark the request failed', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { backend, calls } = fake({
    saveCrawl: async () => {
      throw new Error('relation "secret_internal" does not exist');
    },
  });
  const res = await handleCrawlRequest(post(ask), backend, config);
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(await res.json()), /secret_internal/);
  assert.deepEqual(calls.finished.map((f) => f.status), ['failed']);
});
