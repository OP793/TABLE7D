// End-to-end check against the hosted project in .env:
//   upload the sample poster -> extract-deal -> approve -> deals_tonight lists it -> start_checkin
//   -> redeem_checkin -> a Realtime event arrives (with no user ids) and venue_stats goes up by one.
// It uses throwaway student / staff / admin accounts at the demo venue and deletes everything it
// created at the end. Makes one model call (a few pence).   npm run smoke
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { nightDate } from '../supabase/functions/extract-deal/extract.ts';
import { DEMO_VENUE, emailDomain, env, serviceClient } from './lib/supabase.ts';

const CITY = 'newcastle';
const { SUPABASE_URL, SUPABASE_ANON_KEY } = env('SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY');
const service = serviceClient();
const newClient = () =>
  createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const created = { users: [] as string[], poster: null as string | null, jobId: null as string | null, deals: [] as string[] };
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
    const channel: RealtimeChannel = staff.client.channel(`venue-${DEMO_VENUE.id}`).on(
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
    await sleep(1500); // give the server a moment to start streaming changes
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
  if (created.poster) await service.storage.from('posters').remove([created.poster]);
  for (const id of created.users) await service.auth.admin.deleteUser(id);
  console.log(`  cleaned up ${deals.length} deal(s), ${created.users.length} throwaway user(s) and the uploaded poster`);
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
