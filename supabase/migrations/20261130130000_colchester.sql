-- Colchester. Students there add deals through /add; admins approve them as usual.
-- The city row exists so the night RPCs answer with no deals instead of "unknown city", and so
-- new venues can be pinned within 25 km of the centre (which takes in Wivenhoe and the University
-- of Essex).
insert into public.cities (id, name, timezone, centre_lat, centre_lng) values
  ('colchester', 'Colchester', 'Europe/London', 51.8895, 0.9025)
on conflict (id) do nothing;
