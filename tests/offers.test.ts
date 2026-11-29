// Deals at one venue on the same days at the same times show as one set of offers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupOffers, offersWith, offerTitles } from '../src/lib/offers.ts';
import type { DealRow } from '../src/types/api.ts';

let n = 0;
const deal = (venue: string, title: string, price: number | null, start = '23:00:00', end: string | null = '03:00:00', days = [4]): DealRow => ({
  id: `d${++n}`,
  venue_id: venue,
  title,
  description: null,
  category: 'drinks',
  price_pence: price,
  items: [],
  days_of_week: days,
  start_time: start,
  end_time: end,
  valid_from: '2026-09-01',
  valid_until: null,
  last_confirmed_at: '2026-11-28',
  venue_name: venue,
  area: '',
  lat: null,
  lng: null,
  live_now: false,
  days_since_confirmed: 1,
  featured: false,
});

test('same venue, days and times become one set, cheapest first, in the first deal\'s place', () => {
  const entry = deal('points', 'Skint Thursdays: entry from £1', 100);
  const vks = deal('points', 'Skint Thursdays: 3 VKs for £9.50', 950);
  const other = deal('cut', 'Blur Tuesdays: £3 J-bombs', 300);
  const trebles = deal('points', 'Skint Thursdays: 3 trebles for £9.50', 950, '23:00', '03:00', [4]);
  const sets = groupOffers([vks, other, entry, trebles]);
  assert.deepEqual(sets.map((s) => s.map((d) => d.id)), [[entry.id, vks.id, trebles.id], [other.id]]);
  assert.deepEqual(offerTitles(sets[0]), {
    heading: 'Skint Thursdays',
    titles: ['entry from £1', '3 VKs for £9.50', '3 trebles for £9.50'],
  });
});

test('a different time, end time or day keeps deals apart', () => {
  const a = deal('beat', 'Happy hour: 2-for-1 cocktails', null, '17:00', '20:00', [1, 2, 3, 4]);
  const b = deal('beat', 'Happy hour: 2-for-1 cocktails', null, '15:00', '18:00', [5, 6, 7]);
  const c = deal('beat', 'Happy hour: £5 pints', 500, '17:00', null, [1, 2, 3, 4]);
  const d = deal('beat', 'Happy hour: £5 pints', 500, '17:00', '20:00', [4, 3, 2, 1]);
  assert.deepEqual(groupOffers([a, b, c, d]).map((s) => s.length), [2, 1, 1]);
});

test('without a shared name the heading counts the deals and titles stay whole', () => {
  const offers = [deal('gladstone', '£1.99 tequila shots', 199), deal('gladstone', '£3.49 Coors/Aspall', 349)];
  assert.deepEqual(offerTitles(offers), { heading: '2 deals', titles: ['£1.99 tequila shots', '£3.49 Coors/Aspall'] });
  assert.equal(offerTitles([offers[0]]).heading, '£1.99 tequila shots');
});

test('offersWith finds the same-time offers for a deal page and includes the deal itself', () => {
  const a = deal('mojo', 'Students: £4.50 Heineken pints', 450, '17:00', '00:00');
  const b = deal('mojo', 'Students: 2 cocktails for £14', 1400, '17:00', '00:00');
  const c = deal('mojo', 'Late: £3 shots', 300, '00:00', '03:00');
  assert.deepEqual(offersWith(a, [b, c]).map((d) => d.id), [a.id, b.id]);
  assert.deepEqual(offersWith(c, []).map((d) => d.id), [c.id]);
});
