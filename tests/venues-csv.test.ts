// The venue CSV importer's parsing and validation (no database needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, slugify, toVenueRows } from '../scripts/lib/venues-csv.ts';

test('parseCsv handles quotes, commas, escaped quotes, CRLF and # comments', () => {
  const csv = '﻿city_id,name,address\r\n# skip me, please\r\nnewcastle,"Bar ""Quotes""","1 A St, Newcastle"\r\n\r\n';
  assert.deepEqual(parseCsv(csv), [
    ['city_id', 'name', 'address'],
    ['newcastle', 'Bar "Quotes"', '1 A St, Newcastle'],
  ]);
});

test('slugify makes URL-safe slugs', () => {
  assert.equal(slugify("Mimo's Bar & Kitchen"), 'mimos-bar-and-kitchen');
  assert.equal(slugify('  Café   Nero!! '), 'cafe-nero');
});

test('toVenueRows validates like the database and reports line numbers', () => {
  const table = parseCsv(
    [
      'city_id,name,slug,area,lat,lng,instagram_handle,website',
      'newcastle,Good Bar,,Town,54.97,-1.61,@goodbar,https://good.example',
      'Newcastle,Bad City,,Town,,,,',
      'newcastle,Bad Coords,,Town,190,0,,',
      'newcastle,Bad Site,,Town,,,,www.example.com',
      'newcastle,Good Bar,,Jesmond,,,,',
    ].join('\n'),
  );
  const { rows, errors } = toVenueRows(table);
  assert.deepEqual(rows, [
    {
      city_id: 'newcastle', name: 'Good Bar', slug: 'good-bar', area: 'Town', address: null, lat: 54.97,
      lng: -1.61, instagram_handle: 'goodbar', website: 'https://good.example', is_demo: false,
    },
  ]);
  assert.equal(errors.length, 4);
  assert.match(errors[0], /^Line 3: city_id/);
  assert.match(errors[1], /^Line 4: lat must be/);
  assert.match(errors[2], /^Line 5: website/);
  assert.match(errors[3], /^Line 6: duplicate venue newcastle\/good-bar/);
});

test('missing or unknown columns are rejected up front', () => {
  assert.deepEqual(toVenueRows(parseCsv('name,colour\nX,red')).errors, ['Missing column: city_id', 'Unknown column: colour']);
});

test('the committed template imports nothing and has no problems', () => {
  const { rows, errors } = toVenueRows(parseCsv(readFileSync('supabase/seed/venues_template.csv', 'utf8')));
  assert.deepEqual([rows, errors], [[], []]);
});
