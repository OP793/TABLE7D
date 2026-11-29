// extract-deal request flow with a fake backend: auth, limits, files, the model and the drafts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../supabase/functions/extract-deal/handler.ts';
import type { Backend, HandlerConfig } from '../supabase/functions/extract-deal/handler.ts';
import { HttpError } from '../supabase/functions/extract-deal/extract.ts';
import type { ModelMessage, ModelRequest } from '../supabase/functions/extract-deal/extract.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const config: HandlerConfig = {
  model: 'claude-sonnet-5-5',
  apiKeyConfigured: true,
  now: () => new Date('2026-11-28T20:00:00Z'),
};

const OUTPUT = {
  venue_name: 'The Placeholder Arms',
  notes: '',
  deals: [
    {
      title: '£3 pints', description: 'House lager', category: 'drinks', days_of_week: [1, 2, 3, 4, 5, 6, 7],
      start_time: '17:00', end_time: '', price_gbp: '3', items: ['pint of house lager'], valid_from: '',
      valid_until: '', conditions: '', compliance_flags: [], confidence: 0.93,
    },
    {
      title: 'Ladies drink free', description: '', category: 'drinks', days_of_week: [5], start_time: '22:00',
      end_time: '23:00', price_gbp: '0', items: [], valid_from: '', valid_until: '', conditions: '',
      compliance_flags: [], confidence: 0.8,
    },
  ],
};

const toolMessage = (input: unknown) =>
  ({
    model: 'claude-sonnet-5-5',
    stop_reason: 'tool_use',
    content: [{ type: 'tool_use', id: 'toolu_1', name: 'record_deals', input }],
    usage: { input_tokens: 10, output_tokens: 10 },
  }) as unknown as ModelMessage;

function fake(overrides: Partial<Backend> = {}) {
  const calls = {
    claims: 0,
    finished: [] as { id: string; status: string; raw: any }[],
    inserted: [] as any[],
    requests: [] as ModelRequest[],
    venueRequests: [] as any[],
    approvals: [] as { userId: string; dealIds: string[] }[],
  };
  const backend: Backend = {
    userIdForToken: async (token) => (token === 'good-token' ? USER : null),
    getCity: async (id) =>
      id === 'newcastle'
        ? { id, name: 'Newcastle', timezone: 'Europe/London', centre_lat: 54.978, centre_lng: -1.618 }
        : null,
    requestVenue: async (cityId, venue, userId) => {
      calls.venueRequests.push({ cityId, venue, userId });
      return 'request-1';
    },
    getVenue: async () => null,
    claimJob: async () => {
      calls.claims++;
      return 'job-1';
    },
    downloadPoster: async (path) => (path === `${USER}/poster.png` ? PNG : null),
    matchVenue: async (_city, name) =>
      name === 'The Placeholder Arms' ? { venue_id: 'venue-1', venue_name: 'The Placeholder Arms', similarity: 1 } : null,
    insertDrafts: async (rows) => {
      calls.inserted.push(...rows);
      return rows.map((row, i) => ({ id: `deal-${i}`, ...row }));
    },
    approveAdminDrafts: async (userId, dealIds) => {
      calls.approvals.push({ userId, dealIds });
      return [];
    },
    finishJob: async (id, status, raw) => {
      calls.finished.push({ id, status, raw });
    },
    callModel: async (request) => {
      calls.requests.push(request);
      return toolMessage(OUTPUT);
    },
    ...overrides,
  };
  return { backend, calls };
}

const post = (body: unknown, token: string | null = 'good-token') =>
  new Request('http://localhost/extract-deal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const poster = { city_id: 'newcastle', image_path: `${USER}/poster.png` };

test('CORS preflight and method checks', async () => {
  const { backend } = fake();
  const preflight = await handleRequest(new Request('http://localhost', { method: 'OPTIONS' }), backend, config);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal((await handleRequest(new Request('http://localhost'), backend, config)).status, 405);
});

test('401 without a valid session; nothing is counted', async () => {
  const { backend, calls } = fake();
  assert.equal((await handleRequest(post(poster, null), backend, config)).status, 401);
  assert.equal((await handleRequest(post(poster, 'expired'), backend, config)).status, 401);
  assert.equal(calls.claims, 0);
});

test('400/403/404/503 before the rate limit is touched', async () => {
  const { backend, calls } = fake();
  assert.equal((await handleRequest(post('{not json'), backend, config)).status, 400);
  const otherFolder = { city_id: 'newcastle', image_path: '22222222-2222-4222-8222-222222222222/p.png' };
  assert.equal((await handleRequest(post(otherFolder), backend, config)).status, 403);
  assert.equal((await handleRequest(post({ ...poster, city_id: 'gotham' }), backend, config)).status, 404);
  const noKey = await handleRequest(post(poster), backend, { ...config, apiKeyConfigured: false });
  assert.equal(noKey.status, 503);
  assert.equal(calls.claims, 0);
});

test('429 with Retry-After when the user is over the limit', async () => {
  const { backend, calls } = fake({
    claimJob: async () => {
      throw new HttpError(429, 'Too many requests: rate limit: 20 poster reads per hour.', { 'Retry-After': '120' });
    },
  });
  const res = await handleRequest(post(poster), backend, config);
  assert.equal(res.status, 429);
  assert.equal(res.headers.get('Retry-After'), '120');
  assert.match((await res.json()).error, /20 poster reads per hour/);
  assert.equal(calls.finished.length, 0);
});

test('missing or non-image posters fail cleanly and the job is marked failed', async () => {
  const missing = fake();
  const res = await handleRequest(post({ ...poster, image_path: `${USER}/nope.png` }), missing.backend, config);
  assert.equal(res.status, 404);
  assert.deepEqual(missing.calls.finished.map((f) => f.status), ['failed']);

  const notImage = fake({ downloadPoster: async () => new TextEncoder().encode('<html>hi</html>') });
  assert.equal((await handleRequest(post(poster), notImage.backend, config)).status, 415);
  assert.equal(notImage.calls.requests.length, 0, 'the model is never called');
});

test('happy path: drafts are inserted as drafts, owned by the caller, at the matched venue', async () => {
  const { backend, calls } = fake();
  const res = await handleRequest(post(poster), backend, config);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.job_id, 'job-1');
  assert.deepEqual(body.venue_match, { venue_id: 'venue-1', venue_name: 'The Placeholder Arms', similarity: 1 });
  assert.equal(body.drafts.length, 2);
  for (const draft of body.drafts) {
    assert.equal(draft.status, 'draft');
    assert.equal(draft.created_by, USER);
    assert.equal(draft.venue_id, 'venue-1');
    assert.equal(draft.source_type, 'poster');
    assert.equal(draft.source_image_path, `${USER}/poster.png`);
    assert.equal(draft.extraction_job_id, 'job-1');
    assert.equal(draft.valid_from, '2026-11-28');
  }
  assert.equal(body.drafts[0].price_pence, 300);
  assert.equal(body.drafts[0].confidence, 0.93);
  assert.deepEqual(body.drafts[1].compliance_flags, ['discriminatory'], 'the keyword backstop caught it');

  const sent = calls.requests[0].messages[0].content as Array<Record<string, any>>;
  assert.equal(sent[0].source.data, Buffer.from(PNG).toString('base64'));
  assert.equal(sent[0].source.media_type, 'image/png');
  assert.deepEqual(calls.finished.map((f) => [f.status, f.raw.draft_ids]), [['succeeded', ['deal-0', 'deal-1']]]);
});

test('a venue name the AI reads but we do not know is requested automatically', async () => {
  const { backend, calls } = fake({
    matchVenue: async () => null,
    callModel: async () => toolMessage({ ...OUTPUT, venue_name: 'Mimos, Osborne Road' }),
  });
  const body = await (await handleRequest(post({ city_id: 'newcastle', post_text: 'Mimos: 3 trebles £12 Weds' }), backend, config)).json();
  assert.equal(body.venue_match, null);
  assert.deepEqual(body.new_venue, { name: 'Mimos', area: null }, 'the street is dropped from the name');
  assert.deepEqual(calls.venueRequests, [
    { cityId: 'newcastle', venue: { name: 'Mimos', area: null, lat: null, lng: null }, userId: USER },
  ]);
  assert.ok(body.drafts.every((d: any) => d.venue_id === null && d.venue_request_id === 'request-1'));
  assert.ok(body.warnings.some((w: string) => /"Mimos" is a new venue/.test(w)));
});

test('no venue name at all: no request, and the response says what to do', async () => {
  const { backend, calls } = fake({ callModel: async () => toolMessage({ ...OUTPUT, venue_name: '' }) });
  const body = await (await handleRequest(post(poster), backend, config)).json();
  assert.equal(body.new_venue, null);
  assert.equal(calls.venueRequests.length, 0);
  assert.ok(body.warnings.some((w: string) => /could not be read/.test(w)));
});

test('a venue name with the street added still matches the venue', async () => {
  for (const venue_name of ['The Placeholder Arms, Bigg Market', 'The Placeholder Arms (City Centre)', 'The Placeholder Arms - Newcastle']) {
    const { backend } = fake({ callModel: async () => toolMessage({ ...OUTPUT, venue_name }) });
    const body = await (await handleRequest(post(poster), backend, config)).json();
    assert.equal(body.venue_match?.venue_name, 'The Placeholder Arms', venue_name);
  }
});

test('model refusals and API failures map to clear errors and failed jobs', async () => {
  const refused = fake({
    callModel: async () =>
      ({ model: 'm', stop_reason: 'refusal', content: [], usage: {} }) as unknown as ModelMessage,
  });
  assert.equal((await handleRequest(post(poster), refused.backend, config)).status, 422);
  assert.deepEqual(refused.calls.finished.map((f) => f.status), ['failed']);

  const busy = fake({
    callModel: async () => {
      throw new HttpError(503, 'The AI service is busy. Try again in a minute.', { 'Retry-After': '60' });
    },
  });
  const res = await handleRequest(post(poster), busy.backend, config);
  assert.deepEqual([res.status, res.headers.get('Retry-After')], [503, '60']);
});

test('unexpected errors return a generic 500 without internals', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { backend, calls } = fake({
    insertDrafts: async () => {
      throw new Error('duplicate key value violates unique constraint "secret_internal_name"');
    },
  });
  const res = await handleRequest(post(poster), backend, config);
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(await res.json()), /secret_internal_name/);
  assert.deepEqual(calls.finished.map((f) => f.status), ['failed']);
});

const lonsdale = { name: '  The   Lonsdale ', area: 'Jesmond', lat: 54.9862, lng: -1.6043 };

test('a typed venue we know is matched; the poster name is not used', async () => {
  const { backend, calls } = fake({
    callModel: async () => toolMessage({ ...OUTPUT, venue_name: 'Somewhere Else' }),
  });
  const body = await (
    await handleRequest(post({ ...poster, new_venue: { name: 'The Placeholder Arms' } }), backend, config)
  ).json();
  assert.equal(body.venue_match.venue_id, 'venue-1');
  assert.equal(body.new_venue, null);
  assert.equal(calls.venueRequests.length, 0);
});

test('a typed venue we do not know is requested, with or without a pin', async () => {
  const { backend, calls } = fake();
  const res = await handleRequest(post({ ...poster, new_venue: lonsdale }), backend, config);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.venue_match, null, 'the typed name wins over the poster name');
  assert.deepEqual(body.new_venue, { name: 'The Lonsdale', area: 'Jesmond' });
  assert.deepEqual(calls.venueRequests, [
    { cityId: 'newcastle', venue: { name: 'The Lonsdale', area: 'Jesmond', lat: 54.9862, lng: -1.6043 }, userId: USER },
  ]);
  assert.ok(body.drafts.every((d: any) => d.venue_id === null && d.venue_request_id === 'request-1'));

  const noPin = fake();
  const second = await (
    await handleRequest(post({ ...poster, new_venue: { name: 'Little Buildings' } }), noPin.backend, config)
  ).json();
  assert.deepEqual(second.new_venue, { name: 'Little Buildings', area: null });
  assert.deepEqual(noPin.calls.venueRequests[0].venue, { name: 'Little Buildings', area: null, lat: null, lng: null });
});

test('new venue: bad input and far-away pins are refused before the rate limit', async () => {
  const cases: [unknown, number, RegExp][] = [
    [{ ...lonsdale, name: 'x' }, 400, /2 to 120 characters/],
    [{ ...lonsdale, lat: '54.98' }, 400, /map pin/],
    [{ ...lonsdale, lng: null }, 400, /map pin/],
    [{ ...lonsdale, lat: 53.4048, lng: -2.9806 }, 400, /too far from Newcastle/],
    ['The Lonsdale', 400, /must be an object/],
  ];
  for (const [newVenue, status, message] of cases) {
    const { backend, calls } = fake();
    const res = await handleRequest(post({ ...poster, new_venue: newVenue }), backend, config);
    assert.equal(res.status, status);
    assert.match((await res.json()).error, message);
    assert.equal(calls.claims, 0);
  }
  const { backend } = fake();
  const both = await handleRequest(
    post({ ...poster, venue_id: '22222222-2222-4222-8222-222222222222', new_venue: lonsdale }),
    backend,
    config,
  );
  assert.equal(both.status, 400);
});

test('new venue: no request is saved when nothing could be read', async () => {
  const { backend, calls } = fake({ callModel: async () => toolMessage({ ...OUTPUT, deals: [] }) });
  const body = await (await handleRequest(post({ ...poster, new_venue: lonsdale }), backend, config)).json();
  assert.equal(body.drafts.length, 0);
  assert.equal(body.new_venue, null);
  assert.equal(calls.venueRequests.length, 0);
});

test("an admin's drafts go live straight away; the rest of the response is unchanged", async () => {
  const { backend, calls } = fake({
    approveAdminDrafts: async (userId, dealIds) => {
      calls.approvals.push({ userId, dealIds });
      return dealIds.slice(0, 1);
    },
  });
  const res = await handleRequest(post(poster), backend, config);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(calls.approvals, [{ userId: USER, dealIds: body.drafts.map((d: any) => d.id) }]);
  assert.equal(body.approved, 1);
  assert.equal(body.drafts[0].status, 'live');
  assert.ok(body.drafts.slice(1).every((d: any) => d.status === 'draft'));
  assert.deepEqual(calls.finished.at(-1)?.raw.approved_ids, [body.drafts[0].id]);
});

test('if approving fails, the drafts still save and wait in the queue', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { backend } = fake({
    approveAdminDrafts: async () => {
      throw new Error('db down');
    },
  });
  const res = await handleRequest(post(poster), backend, config);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.approved, 0);
  assert.ok(body.drafts.every((d: any) => d.status === 'draft'));
});
