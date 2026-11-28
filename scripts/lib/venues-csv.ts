// CSV -> venue rows, checked against the same rules as the venues table.

export type VenueRow = {
  city_id: string;
  name: string;
  slug: string;
  area: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  instagram_handle: string | null;
  website: string | null;
  is_demo: false;
};

/** RFC 4180-style CSV: commas, double-quoted fields, "" for a quote. Lines starting with # are skipped. */
export function parseCsv(text: string): string[][] {
  const source = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const REQUIRED = ['city_id', 'name'];
const KNOWN = ['city_id', 'name', 'slug', 'area', 'address', 'lat', 'lng', 'instagram_handle', 'website'];

/** Returns rows to upsert, or the problems found (with CSV line numbers counting the header as 1). */
export function toVenueRows(table: string[][]): { rows: VenueRow[]; errors: string[] } {
  const [header, ...records] = table;
  const errors: string[] = [];
  if (!header) return { rows: [], errors: ['The file is empty.'] };
  const columns = header.map((h) => h.trim().toLowerCase());
  for (const name of REQUIRED) if (!columns.includes(name)) errors.push(`Missing column: ${name}`);
  for (const name of columns) if (!KNOWN.includes(name)) errors.push(`Unknown column: ${name}`);
  if (errors.length > 0) return { rows: [], errors };

  const rows: VenueRow[] = [];
  const seen = new Set<string>();
  records.forEach((record, index) => {
    const line = index + 2;
    const get = (name: string) => {
      const value = record[columns.indexOf(name)]?.trim() ?? '';
      return value === '' ? null : value;
    };
    const problems: string[] = [];
    const cityId = get('city_id') ?? '';
    const name = get('name') ?? '';
    if (!/^[a-z][a-z0-9-]{1,39}$/.test(cityId)) problems.push('city_id must look like "newcastle"');
    if (name.length < 1 || name.length > 120) problems.push('name is required (max 120 characters)');
    const slug = get('slug') ?? slugify(name);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) problems.push(`slug "${slug}" must be lower-case words joined by -`);
    const number = (field: string, min: number, max: number) => {
      const raw = get(field);
      if (raw === null) return null;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < min || value > max) {
        problems.push(`${field} must be a number between ${min} and ${max}`);
        return null;
      }
      return value;
    };
    const lat = number('lat', -90, 90);
    const lng = number('lng', -180, 180);
    const instagram = get('instagram_handle')?.replace(/^@/, '') ?? null;
    if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) problems.push('instagram_handle is not a valid handle');
    const website = get('website');
    if (website && !/^https?:\/\//.test(website)) problems.push('website must start with http:// or https://');
    const area = get('area');
    const address = get('address');
    if (area && area.length > 60) problems.push('area is limited to 60 characters');
    if (address && address.length > 200) problems.push('address is limited to 200 characters');
    const key = `${cityId}/${slug}`;
    if (seen.has(key)) problems.push(`duplicate venue ${key} in this file`);
    seen.add(key);

    if (problems.length > 0) {
      errors.push(`Line ${line}: ${problems.join('; ')}`);
      return;
    }
    rows.push({ city_id: cityId, name, slug, area, address, lat, lng, instagram_handle: instagram, website, is_demo: false });
  });
  return { rows, errors };
}
