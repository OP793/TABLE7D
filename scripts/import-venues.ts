// Imports real venues from a CSV into the project in .env (service role, your machine only).
// Upserts on (city_id, slug), so re-running updates venues instead of duplicating them.
// Nothing is written if any line has a problem.
//   npm run import:venues -- path/to/venues.csv --dry-run
//   npm run import:venues -- path/to/venues.csv
// Columns: see supabase/seed/venues_template.csv.
import { readFileSync } from 'node:fs';
import { serviceClient } from './lib/supabase.ts';
import { parseCsv, toVenueRows } from './lib/venues-csv.ts';

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const file = args.find((arg) => !arg.startsWith('--')) ?? 'supabase/seed/venues_template.csv';

  const { rows, errors } = toVenueRows(parseCsv(readFileSync(file, 'utf8')));
  if (errors.length > 0) {
    console.error(`${file} has problems, nothing was imported:\n  ${errors.join('\n  ')}`);
    process.exit(1);
  }
  if (rows.length === 0) {
    console.log(`${file} has no venues yet (only the header and # comments).`);
    return;
  }

  const service = serviceClient();
  const { data: cities, error: cityError } = await service.from('cities').select('id');
  if (cityError) throw cityError;
  const known = new Set((cities ?? []).map((c: { id: string }) => c.id));
  const unknown = [...new Set(rows.map((r) => r.city_id).filter((id) => !known.has(id)))];
  if (unknown.length > 0) {
    console.error(`Unknown city ids: ${unknown.join(', ')}. Load supabase/seed.sql or add the city first.`);
    process.exit(1);
  }

  console.log(`${rows.length} venue(s) in ${file}:`);
  for (const row of rows) console.log(`  ${row.city_id}/${row.slug}  ${row.name}  (${row.area ?? 'no area'})`);
  if (dryRun) {
    console.log('Dry run: nothing written.');
    return;
  }
  const { data, error } = await service.from('venues').upsert(rows, { onConflict: 'city_id,slug' }).select('id');
  if (error) throw error;
  console.log(`Imported or updated ${data?.length ?? 0} venue(s).`);
}

main().catch((error) => {
  console.error('import-venues failed:', error.message ?? error);
  process.exit(1);
});
