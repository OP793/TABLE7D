-- NCL Deals demo seed. Safe to re-run: fixed ids + upserts.
-- The venues and deals below are FICTIONAL (is_demo = true). Do not add real venues' deals here:
-- real data comes in through the extract-deal function or scripts/import-venues.ts.

insert into public.cities (id, name, timezone, centre_lat, centre_lng) values
  ('newcastle', 'Newcastle', 'Europe/London', 54.978, -1.618),
  ('durham',    'Durham',    'Europe/London', 54.776, -1.575),
  ('brighton',  'Brighton',  'Europe/London', 50.8225, -0.1372),
  ('liverpool', 'Liverpool', 'Europe/London', 53.4048, -2.9806),
  ('colchester', 'Colchester', 'Europe/London', 51.8895, 0.9025)
on conflict (id) do update
  set name = excluded.name, timezone = excluded.timezone,
      centre_lat = excluded.centre_lat, centre_lng = excluded.centre_lng;

insert into public.venues (id, city_id, name, slug, area, address, lat, lng, is_demo) values
  ('0d000000-0000-4000-8000-000000000001', 'newcastle', 'The Placeholder Arms', 'the-placeholder-arms', 'City Centre', 'Demo venue (fictional), City Centre',54.9741, -1.6147, true),
  ('0d000000-0000-4000-8000-000000000002', 'newcastle', 'Lorem Ipsum Lounge',   'lorem-ipsum-lounge',   'City Centre', 'Demo venue (fictional), City Centre',54.9706, -1.6159, true),
  ('0d000000-0000-4000-8000-000000000003', 'newcastle', 'The Test Pattern',     'the-test-pattern',     'Jesmond',  'Demo venue (fictional), Jesmond',  54.9868, -1.6063, true),
  ('0d000000-0000-4000-8000-000000000004', 'newcastle', 'Sandbox Social',       'sandbox-social',       'Jesmond',  'Demo venue (fictional), Jesmond',  54.9893, -1.6041, true),
  ('0d000000-0000-4000-8000-000000000005', 'newcastle', 'The Dummy Data Tap',   'the-dummy-data-tap',   'Ouseburn', 'Demo venue (fictional), Ouseburn', 54.9727, -1.5897, true),
  ('0d000000-0000-4000-8000-000000000006', 'newcastle', 'Staging Wharf',        'staging-wharf',        'Quayside', 'Demo venue (fictional), Quayside', 54.9688, -1.6016, true)
on conflict (id) do update
  set city_id = excluded.city_id, name = excluded.name, slug = excluded.slug, area = excluded.area,
      address = excluded.address, lat = excluded.lat, lng = excluded.lng, is_demo = true;

-- Live demo deals spread over the week (ISO weekdays: 1 = Mon ... 7 = Sun).
-- last_confirmed_at is recent so they count as fresh; valid_from is in the past.
insert into public.deals (
  id, venue_id, title, description, category, price_pence, items, days_of_week,
  start_time, end_time, valid_from, source_type, status, last_confirmed_at
) values
  ('de000000-0000-4000-8000-000000000001', '0d000000-0000-4000-8000-000000000001',
   '£3 house spirit & mixer', 'Any house spirit with a mixer. Demo deal.', 'drinks', 300,
   '{"house spirit & mixer"}', '{1,2}', '19:00', '23:00', current_date - 30, 'manual', 'live', now() - interval '1 day'),
  ('de000000-0000-4000-8000-000000000002', '0d000000-0000-4000-8000-000000000001',
   'Pint & pizza for £9', 'A pint of house lager and a margherita. Demo deal.', 'food', 900,
   '{"pint of house lager","margherita pizza"}', '{4}', '17:00', '21:00', current_date - 30, 'manual', 'live', now() - interval '3 days'),
  ('de000000-0000-4000-8000-000000000003', '0d000000-0000-4000-8000-000000000002',
   '£5 cocktails', 'House cocktails from 9pm until 1am. Demo deal.', 'drinks', 500,
   '{"house cocktail"}', '{5,6}', '21:00', '01:00', current_date - 30, 'manual', 'live', now() - interval '2 days'),
  ('de000000-0000-4000-8000-000000000004', '0d000000-0000-4000-8000-000000000003',
   'Quiz night £2.50 pints', 'House lager during the quiz. Demo deal.', 'drinks', 250,
   '{"pint of house lager"}', '{2}', '19:30', '23:00', current_date - 30, 'manual', 'live', now() - interval '5 days'),
  ('de000000-0000-4000-8000-000000000005', '0d000000-0000-4000-8000-000000000004',
   '£3 pints before midnight', 'House lager and cider. Demo deal.', 'drinks', 300,
   '{"pint of house lager","pint of house cider"}', '{3}', '18:00', '00:00', current_date - 30, 'manual', 'live', now() - interval '1 day'),
  ('de000000-0000-4000-8000-000000000006', '0d000000-0000-4000-8000-000000000004',
   'Sunday nachos £4', 'Loaded nachos to share. Demo deal.', 'food', 400,
   '{"loaded nachos"}', '{7}', '12:00', '20:00', current_date - 30, 'manual', 'live', now() - interval '4 days'),
  ('de000000-0000-4000-8000-000000000007', '0d000000-0000-4000-8000-000000000005',
   '£4 craft halves', 'Any craft beer on tap, by the half, until close. Demo deal.', 'drinks', 400,
   '{"half of craft beer"}', '{6,7}', '12:00', null, current_date - 30, 'manual', 'live', now() - interval '6 hours'),
  ('de000000-0000-4000-8000-000000000008', '0d000000-0000-4000-8000-000000000006',
   '£3 entry before 11pm', 'Club entry on the door before 11pm. Demo deal.', 'entry', 300,
   '{"entry"}', '{6}', '22:00', '23:00', current_date - 30, 'manual', 'live', now() - interval '2 days'),
  ('de000000-0000-4000-8000-000000000009', '0d000000-0000-4000-8000-000000000006',
   'Free entry with student ID', 'Thursday student night, 10pm to 3am. Demo deal.', 'entry', 0,
   '{"entry"}', '{4}', '22:00', '03:00', current_date - 30, 'manual', 'live', now() - interval '3 days'),
  ('de000000-0000-4000-8000-000000000010', '0d000000-0000-4000-8000-000000000005',
   '£3.50 pints of pale', 'House pale ale on Mondays. Demo deal.', 'drinks', 350,
   '{"pint of pale ale"}', '{1}', '17:00', '23:00', current_date - 30, 'manual', 'live', now() - interval '2 days'),
  ('de000000-0000-4000-8000-000000000011', '0d000000-0000-4000-8000-000000000003',
   'Midweek £3 ciders', 'Any cider on draught. Demo deal.', 'drinks', 300,
   '{"pint of cider"}', '{3}', '19:00', '23:00', current_date - 30, 'manual', 'live', now() - interval '1 day'),
  ('de000000-0000-4000-8000-000000000012', '0d000000-0000-4000-8000-000000000001',
   'Fish & chips and a pint £10', 'Friday supper deal. Demo deal.', 'food', 1000,
   '{"fish and chips","pint of house lager"}', '{5}', '17:00', '21:00', current_date - 30, 'manual', 'live', now() - interval '2 days')
on conflict (id) do update
  set venue_id = excluded.venue_id, title = excluded.title, description = excluded.description,
      category = excluded.category, price_pence = excluded.price_pence, items = excluded.items,
      days_of_week = excluded.days_of_week, start_time = excluded.start_time, end_time = excluded.end_time,
      valid_from = excluded.valid_from, valid_until = null, source_type = excluded.source_type,
      status = excluded.status, compliance_flags = '{}', reject_reason = null,
      last_confirmed_at = excluded.last_confirmed_at;

-- One featured slot: The Dummy Data Tap goes first on Saturday nights.
insert into public.featured_slots (id, venue_id, iso_dow, starts_on, ends_on) values
  ('fe000000-0000-4000-8000-000000000001', '0d000000-0000-4000-8000-000000000005', 6,
   current_date - 7, current_date + 90)
on conflict (id) do update
  set venue_id = excluded.venue_id, iso_dow = excluded.iso_dow,
      starts_on = excluded.starts_on, ends_on = excluded.ends_on;

-- Two FICTIONAL demo societies with upcoming events (times relative to when the seed runs).
-- They have no owner account; admins manage them.
insert into public.societies (id, city_id, name, slug, university, description, instagram_handle, verified, is_demo) values
  ('5c000000-0000-4000-8000-000000000001', 'newcastle', 'Demo Board Games Society', 'demo-board-games-society',
   'Newcastle University', 'Fictional demo society: weekly games nights and the odd quiz.', null, true, true),
  ('5c000000-0000-4000-8000-000000000002', 'newcastle', 'Demo Hiking Club', 'demo-hiking-club',
   'Northumbria University', 'Fictional demo society: Sunday walks, then a pub lunch.', null, false, true)
on conflict (id) do update
  set name = excluded.name, slug = excluded.slug, university = excluded.university,
      description = excluded.description, verified = excluded.verified, status = 'active', is_demo = true;

insert into public.society_events (id, society_id, title, description, starts_at, ends_at, venue_id, meeting_point) values
  ('5e000000-0000-4000-8000-000000000001', '5c000000-0000-4000-8000-000000000001',
   'Games night', 'Bring a game or borrow one of ours. Demo event.',
   ((current_date + 1) + time '19:00') at time zone 'Europe/London',
   ((current_date + 1) + time '22:00') at time zone 'Europe/London',
   '0d000000-0000-4000-8000-000000000002', null),
  ('5e000000-0000-4000-8000-000000000002', '5c000000-0000-4000-8000-000000000001',
   'Welcome social', 'Meet the committee. Demo event.',
   ((current_date + 3) + time '20:00') at time zone 'Europe/London', null,
   '0d000000-0000-4000-8000-000000000003', null),
  ('5e000000-0000-4000-8000-000000000003', '5c000000-0000-4000-8000-000000000002',
   'Coast walk and pub lunch', 'Eight miles, then food. Demo event.',
   ((current_date + 8) + time '10:00') at time zone 'Europe/London',
   ((current_date + 8) + time '16:00') at time zone 'Europe/London',
   '0d000000-0000-4000-8000-000000000004', 'Haymarket Metro entrance')
on conflict (id) do update
  set society_id = excluded.society_id, title = excluded.title, description = excluded.description,
      starts_at = excluded.starts_at, ends_at = excluded.ends_at, venue_id = excluded.venue_id,
      meeting_point = excluded.meeting_point, status = 'scheduled';
