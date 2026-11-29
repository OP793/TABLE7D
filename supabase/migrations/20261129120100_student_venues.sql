-- Students can add venues (so new cities can grow without an admin creating every bar first).
-- Deals at a new venue still go through the admin review queue before anyone sees them.

-- Who added which venue. Private: not readable through the API, so user ids aren't exposed.
create table private.venue_additions (
  venue_id    uuid primary key references public.venues (id) on delete cascade,
  added_by    uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index venue_additions_user_idx on private.venue_additions (added_by, created_at);

-- Signed in (anonymous is fine). Returns the new venue, or the existing one if the city already
-- has a venue with that name. The pin must be within 25 km of the city centre. 10 per person per day.
create function public.add_venue(
  p_city text,
  p_name text,
  p_area text,
  p_lat double precision,
  p_lng double precision
)
returns table (id uuid, name text, area text, lat double precision, lng double precision, city_id text)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_area text := nullif(btrim(regexp_replace(coalesce(p_area, ''), '\s+', ' ', 'g')), '');
  v_city public.cities;
  v_km double precision;
  v_base text;
  v_slug text;
  v_n integer := 1;
  v_venue public.venues;
begin
  if v_uid is null then
    raise exception using errcode = 'PT401', message = 'Sign in first.';
  end if;
  select * into v_city from public.cities c where c.id = p_city;
  if not found then
    raise exception using errcode = 'PT404', message = format('Unknown city: %s', p_city);
  end if;
  if v_name is null or length(v_name) not between 2 and 120 then
    raise exception using errcode = '22023', message = 'The venue name must be 2 to 120 characters.';
  end if;
  if length(v_area) > 60 then
    raise exception using errcode = '22023', message = 'The area can be at most 60 characters.';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception using errcode = '22023', message = 'Put the venue on the map.';
  end if;
  -- Equirectangular distance: plenty accurate at city scale.
  v_km := 6371 * sqrt(
    power(radians(p_lat - v_city.centre_lat), 2) +
    power(radians(p_lng - v_city.centre_lng) * cos(radians((p_lat + v_city.centre_lat) / 2)), 2));
  if v_km > 25 then
    raise exception using errcode = '22023', message = format('That pin is too far from %s.', v_city.name);
  end if;

  -- Same name in this city (ignoring case and spacing): use the venue that's already there.
  select * into v_venue from public.venues v
   where v.city_id = p_city and lower(btrim(regexp_replace(v.name, '\s+', ' ', 'g'))) = lower(v_name)
   limit 1;
  if found then
    return query select v_venue.id, v_venue.name, v_venue.area, v_venue.lat, v_venue.lng, v_venue.city_id;
    return;
  end if;

  if not private.is_admin() and (
    select count(*) from private.venue_additions a
     where a.added_by = v_uid and a.created_at > now() - interval '1 day') >= 10 then
    raise exception using errcode = 'PT429', message = 'You can add at most 10 venues a day.';
  end if;

  v_base := private.slugify(v_name);
  if v_base = '' then
    raise exception using errcode = '22023', message = 'The venue name needs some letters or numbers.';
  end if;
  v_slug := v_base;
  while exists (select 1 from public.venues v where v.city_id = p_city and v.slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into public.venues (city_id, name, slug, area, lat, lng)
  values (p_city, v_name, v_slug, v_area, p_lat, p_lng)
  returning * into v_venue;
  insert into private.venue_additions (venue_id, added_by) values (v_venue.id, v_uid);

  return query select v_venue.id, v_venue.name, v_venue.area, v_venue.lat, v_venue.lng, v_venue.city_id;
end;
$$;

revoke execute on function public.add_venue(text, text, text, double precision, double precision)
  from public, anon;
grant execute on function public.add_venue(text, text, text, double precision, double precision)
  to authenticated, service_role;
