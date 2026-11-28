// Imports real deals from a JSON file as DRAFTS, for an admin to approve in the app.
// Venues must exist first (npm run import:venues). Re-running skips deals already imported
// (same venue and title and days), so it never duplicates them.
//   npm run import:deals -- supabase/seed/deals_newcastle.json --dry-run
//   npm run import:deals -- supabase/seed/deals_newcastle.json
import { readFileSync } from 'node:fs';
import { serviceClient } from './lib/supabase.ts';

type DealIn = {
  venue: string;
  title: string;
  category: 'drinks' | 'food' | 'entry' | 'other';
  price_pence: number | null;
  items: string[];
  days: number[];
  start: string;
  end: string | null;
  description: string;
  source: string;
  flags?: string[];
  /** Last night the deal runs (YYYY-MM-DD), for promotions with an end date. */
  until?: string;
};

const sameDays = (a: number[], b: number[]) => [...a].sort().join() === [...b].sort().join();

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const file = args.find((arg) => !arg.startsWith('--'));
  if (!file) {
    console.error('Usage: npm run import:deals -- path/to/deals.json [--dry-run]');
    process.exit(1);
  }
  const { city_id: cityId, deals } = JSON.parse(readFileSync(file, 'utf8')) as { city_id: string; deals: DealIn[] };

  const service = serviceClient();
  const { data: venues, error: venueError } = await service.from('venues').select('id, slug').eq('city_id', cityId);
  if (venueError) throw venueError;
  const venueId = new Map((venues ?? []).map((v: { id: string; slug: string }) => [v.slug, v.id]));
  const missing = [...new Set(deals.map((d) => d.venue).filter((slug) => !venueId.has(slug)))];
  if (missing.length > 0) {
    console.error(`Unknown venues in ${cityId}: ${missing.join(', ')}. Run npm run import:venues first.`);
    process.exit(1);
  }

  const { data: existing, error: existingError } = await service
    .from('deals')
    .select('venue_id, title, days_of_week')
    .in('venue_id', [...venueId.values()]);
  if (existingError) throw existingError;

  const rows = deals
    .filter((d) => !(existing ?? []).some((e) => e.venue_id === venueId.get(d.venue) && e.title === d.title && sameDays(e.days_of_week, d.days)))
    .map((d) => ({
      venue_id: venueId.get(d.venue),
      title: d.title,
      description: `${d.description}\nSource: ${d.source} (checked 28 Nov 2026)`,
      category: d.category,
      price_pence: d.price_pence,
      items: d.items,
      days_of_week: d.days,
      start_time: d.start,
      end_time: d.end,
      source_type: 'venue',
      status: 'draft',
      compliance_flags: d.flags ?? [],
      valid_until: d.until ?? null,
    }));

  console.log(`${deals.length} deal(s) in ${file}, ${deals.length - rows.length} already imported, ${rows.length} new:`);
  for (const r of rows) console.log(`  ${r.title}  (${r.days_of_week.join(',')} ${r.start_time}-${r.end_time ?? 'close'})`);
  if (dryRun || rows.length === 0) {
    if (dryRun) console.log('Dry run: nothing written.');
    return;
  }
  const { error } = await service.from('deals').insert(rows);
  if (error) throw error;
  console.log(`Imported ${rows.length} draft deal(s). Approve them in the app's admin review.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
