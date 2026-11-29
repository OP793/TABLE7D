-- Brighton and Liverpool. Students there add deals through /add; admins approve them as usual.
-- The city rows exist so the night RPCs answer with no deals instead of "unknown city".
insert into public.cities (id, name, timezone, centre_lat, centre_lng) values
  ('brighton',  'Brighton',  'Europe/London', 50.8225, -0.1372),
  ('liverpool', 'Liverpool', 'Europe/London', 53.4048, -2.9806)
on conflict (id) do nothing;
