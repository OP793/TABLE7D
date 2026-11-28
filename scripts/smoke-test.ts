// End-to-end check against the hosted project in .env:
//   upload the sample poster -> extract-deal -> approve -> deals_tonight lists it -> start_checkin
//   -> redeem_checkin -> a Realtime event arrives (with no user ids) and venue_stats goes up by one
//   -> plan-crawl for tomorrow -> register a society -> share the crawl as a society event
//   -> a signed-out visitor sees the event and opens the crawl.
// It uses throwaway student / staff / admin accounts at the demo venue and deletes everything it
// created at the end. Makes two model calls (a few pence).   npm run smoke
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { addDays, nightDate } from '../supabase/functions/_shared/common.ts';
import { anonClient, emailDomain, serviceClient } from './lib/supabase.ts';

const CITY = 'newcastle';
const service = serviceClient();
const newClient = anonClient;

// A throwaway venue named like the sample poster, created for this run and deleted afterwards,
// so the hosted project needs no demo data.
const DEMO_VENUE = { id: '', name: 'The Placeholder Arms' };

const created = {
  venue: null as string | null,
  users: [] as string[],
  poster: null as string | null,
  jobId: null as string | null,
  deals: [] as string[],
  societies: [] as string[],
};
const clients: SupabaseClient[] = [];
const notes: string[] = [];

type Result<T> = { data: T; error: { message: string } | null };
function must<T>(result: Result<T>, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    const value = await fn();
    console.log(`✔ ${name} (${Date.now() - started} ms)`);
    return value;
  } catch (error) {
    console.error(`✖ ${name}: ${(error as Error).message}`);
    throw error;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function within<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([promise, sleep(ms).then(() => Promise.reject(new Error(message)))]);
}

async function throwaway(role: 'student' | 'venue_staff' | 'admin') {
  const email = `smoke-${role.replace('_', '-')}-${randomBytes(4).toString('hex')}@${emailDomain()}`;
  const password = randomBytes(18).toString('base64url');
  const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`create ${email}: ${error?.message}`);
  const id = data.user.id;
  created.users.push(id);
  must(
    await service.from('profiles').update({ role, confirmed_18_at: new Date().toISOString() }).eq('id', id),
    'set up profile',
  );
  if (role === 'venue_staff') {
    must(await service.from('venue_staff').insert({ user_id: id, venue_id: DEMO_VENUE.id }), 'add venue staff');
  }
  const client = newClient();
  clients.push(client);
  const { session } = must(await client.auth.signInWithPassword({ email, password }), `sign in as ${role}`);
  if (!session) throw new Error(`no session for ${role}`);
  return { id, client, token: session.access_token };
}

/** Token use of the latest logged AI call, priced at Claude Sonnet 5.5 list prices ($2 in / $10 out per million). */
async function aiCost(table: 'extraction_jobs' | 'crawl_requests', column: string, value: string): Promise<string> {
  const { data } = await service
    .from(table)
    .select('raw_response')
    .eq(column, value)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const raw = (data?.raw_response ?? null) as { model?: string; usage?: { input_tokens?: number; output_tokens?: number } } | null;
  if (!raw?.usage) return 'no token usage recorded (the simple planner made no AI call)';
  const input = raw.usage.input_tokens ?? 0;
  const output = raw.usage.output_tokens ?? 0;
  return `${raw.model}: ${input} tokens in, ${output} out, about $${((input * 2 + output * 10) / 1e6).toFixed(4)}`;
}

async function redeemedTonight(client: SupabaseClient, night: string): Promise<number> {
  const rows = must(
    await client.rpc('venue_stats', { p_venue_id: DEMO_VENUE.id, p_from: night, p_to: night }),
    'venue_stats',
  ) as { redeemed: number }[];
  return rows[0]?.redeemed ?? 0;
}

async function run() {
  const night = nightDate('Europe/London', new Date());
  const tonightIso = ((new Date(`${night}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

  await step('create a throwaway venue', async () => {
    const slug = `smoke-placeholder-arms-${randomBytes(4).toString('hex')}`;
    const venue = must(
      await service
        .from('venues')
        .insert({ city_id: CITY, name: DEMO_VENUE.name, slug, area: 'City Centre', lat: 54.9741, lng: -1.6147, is_demo: true })
        .select('id')
        .single(),
      'create venue',
    ) as { id: string };
    DEMO_VENUE.id = venue.id;
    created.venue = venue.id;
  });

  const [student, staff, admin] = await step('create a throwaway student, venue staff and admin', () =>
    Promise.all([throwaway('student'), throwaway('venue_staff'), throwaway('admin')]),
  );

  const posterPath = `${student.id}/smoke-${Date.now()}.png`;
  await step('student uploads the sample poster to their own folder', async () => {
    const bytes = readFileSync(join(import.meta.dirname, 'fixtures', 'sample-poster.png'));
    must(await student.client.storage.from('posters').upload(posterPath, bytes, { contentType: 'image/png' }), 'upload');
    created.poster = posterPath;
  });

  const extraction = await step('extract-deal turns it into drafts', async () => {
    const { data, error } = await student.client.functions.invoke('extract-deal', {
      body: { city_id: CITY, image_path: posterPath },
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      const body = context ? await context.json().catch(() => null) : null;
      throw new Error(body?.error ?? error.message);
    }
    created.jobId = data.job_id;
    created.deals.push(...data.drafts.map((d: { id: string }) => d.id));
    if (data.drafts.length === 0) throw new Error('no drafts came back');
    return data;
  });
  console.log(`  venue on poster: "${extraction.venue_name}" -> ${extraction.venue_match?.venue_name ?? 'no match'}`);
  for (const d of extraction.drafts) {
    console.log(
      `  draft: ${d.title} | days ${d.days_of_week.join(',')} | ${d.start_time ?? '?'}-${d.end_time ?? 'close'} | ` +
        `${d.price_pence ?? '?'}p | flags [${d.compliance_flags.join(', ')}] | confidence ${d.confidence}`,
    );
  }
  for (const warning of extraction.warnings) console.log(`  warning: ${warning}`);
  console.log(`  cost: ${await aiCost('extraction_jobs', 'id', extraction.job_id)}`);

  const draft = extraction.drafts.find((d: { title: string }) => /pint/i.test(d.title)) ?? extraction.drafts[0];
  const patch: Record<string, unknown> = {};
  if (draft.venue_id !== DEMO_VENUE.id) patch.venue_id = DEMO_VENUE.id;
  if (!draft.days_of_week.includes(tonightIso)) patch.days_of_week = [1, 2, 3, 4, 5, 6, 7];
  if (!draft.start_time) patch.start_time = '17:00';
  if (draft.valid_from > night) patch.valid_from = night;
  if (Object.keys(patch).length > 0) {
    notes.push(`the model's draft needed fixing before approval: ${JSON.stringify(patch)}`);
    must(await service.from('deals').update(patch).eq('id', draft.id), 'fix draft');
  }

  await step('admin approves it', async () => {
    const override = draft.compliance_flags.length > 0;
    if (override) notes.push(`approved with p_override despite flags [${draft.compliance_flags.join(', ')}]`);
    const deal = must(await admin.client.rpc('approve_deal', { p_deal_id: draft.id, p_override: override }), 'approve_deal');
    if (deal.status !== 'live') throw new Error(`status is ${deal.status}`);
  });

  await step('deals_tonight lists it (not signed in)', async () => {
    const rows = must(await newClient().rpc('deals_tonight', { p_city: CITY }), 'deals_tonight') as { deal_id: string }[];
    if (!rows.some((row) => row.deal_id === draft.id)) throw new Error("the approved deal is not in tonight's list");
  });

  const ticket = await step('student starts a check-in', async () =>
    must(await student.client.rpc('start_checkin', { p_deal_id: draft.id }).single(), 'start_checkin') as {
      code: string;
      expires_at: string;
    },
  );
  console.log(`  code ${ticket.code}, valid until ${ticket.expires_at}`);

  const before = await step("venue dashboard reads tonight's stats", () => redeemedTonight(staff.client, night));

  const live = await step('venue dashboard subscribes to Realtime', async () => {
    await staff.client.realtime.setAuth(staff.token);
    let arrived: (row: Record<string, unknown>) => void = () => {};
    const next = new Promise<Record<string, unknown>>((resolve) => (arrived = resolve));
    let listening: () => void = () => {};
    const databaseReady = new Promise<void>((resolve) => (listening = resolve));
    const channel: RealtimeChannel = staff.client
      .channel(`venue-${DEMO_VENUE.id}`)
      .on('system', {}, (message: { extension?: string; status?: string }) => {
        // "Subscribed to PostgreSQL": only from here on are inserts streamed. On a cold project
        // this can take several seconds after SUBSCRIBED.
        if (message?.extension === 'postgres_changes' && message?.status === 'ok') listening();
      })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'checkin_events', filter: `venue_id=eq.${DEMO_VENUE.id}` },
        (payload) => {
          if (payload.new.deal_id === draft.id) arrived(payload.new);
        },
      );
    await new Promise<void>((resolve, reject) =>
      channel.subscribe((status, error) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status !== 'CLOSED') reject(error ?? new Error(status));
      }),
    );
    await within(databaseReady, 30_000, 'Realtime never confirmed it was listening to the database');
    return { next };
  });

  const title = await step('venue staff redeem the code', async () =>
    must(await staff.client.rpc('redeem_checkin', { p_venue_id: DEMO_VENUE.id, p_code: ticket.code }), 'redeem_checkin'),
  );
  console.log(`  redeemed: ${title}`);

  await step('the dashboard receives a Realtime event with no user ids', async () => {
    const row = await within(live.next, 15_000, 'no Realtime event within 15 seconds');
    const fields = Object.keys(row).sort().join(',');
    if (fields !== 'created_at,deal_id,id,venue_id') throw new Error(`unexpected fields: ${fields}`);
  });

  await step('venue_stats went up by one', async () => {
    const after = await redeemedTonight(staff.client, night);
    if (after !== before + 1) throw new Error(`redeemed went from ${before} to ${after}`);
  });

  // Societies and the crawl planner. Tomorrow night always has deals at 2+ venues (seed + the
  // every-night deal approved above), whatever the time is now.
  const tomorrow = addDays(night, 1);
  const planned = await step('student plans a pub crawl for tomorrow night', async () => {
    const { data, error } = await student.client.functions.invoke('plan-crawl', {
      body: { city_id: CITY, night: tomorrow, start_time: '19:00', stops: 3 },
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      const body = context ? await context.json().catch(() => null) : null;
      throw new Error(body?.error ?? error.message);
    }
    if (data.crawl.stops.length < 2) throw new Error('fewer than two stops');
    return data;
  });
  console.log(`  "${planned.crawl.title}" (${planned.crawl.generated_by}), about £${(planned.estimated_spend_pence / 100).toFixed(2)}`);
  for (const stop of planned.crawl.stops) {
    console.log(`  ${stop.order}. ${stop.arrive}-${stop.leave} ${stop.venue_name}: ${stop.deal_title} (${stop.walk_minutes} min walk) ${stop.note}`);
  }
  for (const warning of planned.warnings) console.log(`  warning: ${warning}`);
  console.log(`  cost: ${await aiCost('crawl_requests', 'user_id', student.id)}`);
  if (planned.crawl.generated_by !== 'ai') notes.push(`plan-crawl used the simple planner: ${planned.warnings[0] ?? ''}`);

  const society = await step('student registers a society', async () => {
    const row = must(
      await student.client.rpc('register_society', { p_city: CITY, p_name: `Smoke Test Society ${randomBytes(3).toString('hex')}` }),
      'register_society',
    ) as { id: string; slug: string };
    created.societies.push(row.id);
    return row;
  });

  await step('they share the crawl and post it as a society event', async () => {
    must(await student.client.from('pub_crawls').update({ is_public: true }).eq('id', planned.crawl.id), 'share crawl');
    must(
      await student.client.from('society_events').insert({
        society_id: society.id,
        title: 'Smoke test crawl',
        starts_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
        venue_id: planned.crawl.stops[0].venue_id,
        crawl_id: planned.crawl.id,
      }),
      'add event',
    );
  });

  await step('anyone sees the event on the society page and can open its crawl', async () => {
    const visitor = newClient();
    const events = must(await visitor.rpc('upcoming_events', { p_city: CITY, p_society_id: society.id }), 'upcoming_events') as {
      crawl_id: string | null;
    }[];
    if (!events.some((event) => event.crawl_id === planned.crawl.id)) throw new Error('event not listed');
    const crawl = must(await visitor.from('pub_crawls').select('id, stops').eq('id', planned.crawl.id).single(), 'open crawl') as {
      stops: unknown[];
    };
    if (crawl.stops.length !== planned.crawl.stops.length) throw new Error('shared crawl looks different');
  });
}

async function cleanUp() {
  for (const client of clients) await client.removeAllChannels();
  if (created.jobId) {
    const { data } = await service.from('deals').select('id').eq('extraction_job_id', created.jobId);
    created.deals.push(...(data ?? []).map((d: { id: string }) => d.id));
  }
  const deals = [...new Set(created.deals)];
  if (deals.length > 0) {
    await service.from('checkin_events').delete().in('deal_id', deals);
    await service.from('deals').delete().in('id', deals);
  }
  if (created.societies.length > 0) await service.from('societies').delete().in('id', created.societies);
  if (created.venue) await service.from('venues').delete().eq('id', created.venue); // its deals and check-ins go with it
  if (created.poster) await service.storage.from('posters').remove([created.poster]);
  for (const id of created.users) await service.auth.admin.deleteUser(id); // their crawls go with them
  console.log(
    `  cleaned up ${deals.length} deal(s), ${created.societies.length} society, ${created.users.length} throwaway user(s), the venue and the uploaded poster`,
  );
}

let failed = false;
try {
  await run();
} catch {
  failed = true;
} finally {
  await cleanUp().catch((error) => console.error('clean-up problem:', error.message));
}
for (const note of notes) console.log(`note: ${note}`);
console.log(failed ? '\nSMOKE TEST FAILED' : '\nSMOKE TEST PASSED');
process.exit(failed ? 1 : 0);
