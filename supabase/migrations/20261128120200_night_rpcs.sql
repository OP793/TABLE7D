-- NCL Deals: night logic and the listing / confirmation / moderation RPCs.
--
-- Errors use PostgREST's custom statuses so the front end gets real HTTP codes:
--   22023 -> 400 bad input, PT401 not signed in, PT403 forbidden, PT404 not found, PT409 conflict.

-- ---------------------------------------------------------------------------
-- Night logic
-- A "night" runs 06:00 -> 06:00 local time, so 00:30 on Thursday still counts as Wednesday night.
-- ---------------------------------------------------------------------------
create function private.night_date(p_tz text, p_at timestamptz) returns date
language sql stable set search_path = public as $$
  select ((p_at at time zone p_tz) - interval '6 hours')::date;
$$;

-- Seconds on the night's clock, which starts at 06:00: 06:00 -> 0, 23:59 -> 64740, 00:30 -> 66600.
create function private.night_seconds(p_t time) returns integer
language sql immutable set search_path = public as $$
  select (floor(extract(epoch from p_t))::integer + 64800) % 86400;
$$;

-- Is local time-of-day p_t inside a deal's window on its night?
-- end_time null = until close (06:00). Windows that cross midnight (end < start on the wall
-- clock) work naturally on the night clock; anything ending past 06:00 is capped there.
create function private.in_window(p_start time, p_end time, p_t time) returns boolean
language sql immutable set search_path = public as $$
  select p_start is not null
     and private.night_seconds(p_t) >= private.night_seconds(p_start)
     and private.night_seconds(p_t) < case
           when p_end is null then 86400
           when private.night_seconds(p_end) > private.night_seconds(p_start) then private.night_seconds(p_end)
           else private.night_seconds(p_end) + 86400
         end;
$$;

create type public.deal_listing as (
  deal_id               uuid,
  venue_id              uuid,
  venue_name            text,
  venue_slug            text,
  area                  text,
  lat                   double precision,
  lng                   double precision,
  title                 text,
  description           text,
  category              public.deal_category,
  price_pence           integer,
  items                 text[],
  days_of_week          smallint[],
  start_time            time,
  end_time              time,
  valid_from            date,
  valid_until           date,
  last_confirmed_at     timestamptz,
  live_now              boolean,
  days_since_confirmed  integer,
  featured              boolean
);

-- Deals on night p_night in a city, as seen at moment p_at. A deal is on a night when it is live,
-- the night's ISO weekday is in days_of_week, the night is inside valid_from..valid_until, and it
-- is fresh (confirmed in the last 14 days). Featured slots change ORDER only.
-- The public RPCs call this with now(); tests call it with fixed moments.
create function private.deals_at(p_city text, p_night date, p_at timestamptz)
returns setof public.deal_listing
language sql stable set search_path = public as $$
  select
    d.id, d.venue_id, v.name, v.slug, v.area, v.lat, v.lng,
    d.title, d.description, d.category, d.price_pence, d.items, d.days_of_week,
    d.start_time, d.end_time, d.valid_from, d.valid_until, d.last_confirmed_at,
    (private.night_date(c.timezone, p_at) = p_night
      and private.in_window(d.start_time, d.end_time, (p_at at time zone c.timezone)::time)) as live_now,
    floor(extract(epoch from (p_at - d.last_confirmed_at)) / 86400)::integer as days_since_confirmed,
    exists (
      select 1 from public.featured_slots f
       where f.venue_id = v.id
         and f.iso_dow = extract(isodow from p_night)
         and p_night between f.starts_on and f.ends_on
    ) as featured
  from public.deals d
  join public.venues v on v.id = d.venue_id
  join public.cities c on c.id = v.city_id
  where c.id = p_city
    and d.status = 'live'
    and extract(isodow from p_night)::smallint = any (d.days_of_week)
    and d.valid_from <= p_night
    and (d.valid_until is null or d.valid_until >= p_night)
    and d.last_confirmed_at >= p_at - interval '14 days'
  order by featured desc, live_now desc, private.night_seconds(d.start_time), v.name, d.title;
$$;

-- ---------------------------------------------------------------------------
-- Listings (anon OK; the front end shows the 18+ gate)
-- ---------------------------------------------------------------------------
create function public.deals_for_night(p_city text, p_night date)
returns setof public.deal_listing
language plpgsql stable set search_path = public as $$
begin
  if p_night is null then
    raise exception using errcode = '22023', message = 'p_night is required';
  end if;
  if not exists (select 1 from public.cities where id = p_city) then
    raise exception using errcode = 'PT404', message = format('unknown city: %s', p_city);
  end if;
  return query select * from private.deals_at(p_city, p_night, now());
end;
$$;

create function public.deals_tonight(p_city text)
returns setof public.deal_listing
language plpgsql stable set search_path = public as $$
declare
  v_tz text;
begin
  select timezone into v_tz from public.cities where id = p_city;
  if not found then
    raise exception using errcode = 'PT404', message = format('unknown city: %s', p_city);
  end if;
  return query select * from private.deals_at(p_city, private.night_date(v_tz, now()), now());
end;
$$;

-- ---------------------------------------------------------------------------
-- Engagement
-- ---------------------------------------------------------------------------
create function public.log_deal_event(p_deal_id uuid, p_type public.deal_event_type)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_deal_id is null or p_type is null then
    raise exception using errcode = '22023', message = 'p_deal_id and p_type are required';
  end if;
  if not exists (select 1 from public.deals where id = p_deal_id and status = 'live') then
    raise exception using errcode = 'PT404', message = 'deal not found';
  end if;
  insert into public.deal_events (deal_id, user_id, type) values (p_deal_id, auth.uid(), p_type);
end;
$$;

create function public.confirm_18()
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_at timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  insert into public.profiles (id, confirmed_18_at) values (v_uid, now())
  on conflict (id) do update
    set confirmed_18_at = coalesce(public.profiles.confirmed_18_at, excluded.confirmed_18_at)
  returning confirmed_18_at into v_at;
  return v_at;
end;
$$;

-- still_on = true refreshes last_confirmed_at. Three distinct "ended" votes since the last
-- confirmation move the deal to needs_recheck. One vote per user per deal per night (re-voting
-- changes it).
create function public.confirm_deal(p_deal_id uuid, p_still_on boolean)
returns table (status public.deal_status, last_confirmed_at timestamptz, ended_votes integer)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_deal public.deals;
  v_tz text;
  v_ended integer := 0;
begin
  if v_uid is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  if not private.is_18_confirmed() then
    raise exception using errcode = 'PT403', message = 'confirm you are 18+ first';
  end if;
  if p_deal_id is null or p_still_on is null then
    raise exception using errcode = '22023', message = 'p_deal_id and p_still_on are required';
  end if;

  select d.* into v_deal from public.deals d where d.id = p_deal_id and d.status = 'live' for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'deal not found';
  end if;
  select c.timezone into v_tz
    from public.venues v join public.cities c on c.id = v.city_id
   where v.id = v_deal.venue_id;

  insert into public.confirmations (deal_id, user_id, still_on, night_date)
  values (p_deal_id, v_uid, p_still_on, private.night_date(v_tz, now()))
  on conflict (deal_id, user_id, night_date)
  do update set still_on = excluded.still_on, created_at = now();

  if p_still_on then
    update public.deals d set last_confirmed_at = now() where d.id = p_deal_id returning d.* into v_deal;
  else
    select count(distinct cf.user_id)::integer into v_ended
      from public.confirmations cf
     where cf.deal_id = p_deal_id
       and not cf.still_on
       and (v_deal.last_confirmed_at is null or cf.created_at > v_deal.last_confirmed_at);
    if v_ended >= 3 then
      update public.deals d set status = 'needs_recheck' where d.id = p_deal_id returning d.* into v_deal;
    end if;
  end if;

  return query select v_deal.status, v_deal.last_confirmed_at, v_ended;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moderation (admins only). SECURITY INVOKER: admins already have update rights via RLS.
-- ---------------------------------------------------------------------------
create function public.approve_deal(p_deal_id uuid, p_override boolean default false)
returns public.deals
language plpgsql set search_path = public as $$
declare
  v_deal public.deals;
begin
  if not private.is_admin() then
    raise exception using errcode = 'PT403', message = 'admins only';
  end if;
  select * into v_deal from public.deals where id = p_deal_id for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'deal not found';
  end if;
  if cardinality(v_deal.compliance_flags) > 0 and not coalesce(p_override, false) then
    raise exception using
      errcode = 'PT409',
      message = 'deal has compliance flags: ' || array_to_string(v_deal.compliance_flags, ', '),
      hint = 'Edit the deal, or call approve_deal with p_override = true after a human review.';
  end if;
  if v_deal.venue_id is null or v_deal.start_time is null or cardinality(v_deal.days_of_week) = 0 then
    raise exception using
      errcode = 'PT409',
      message = 'deal needs a venue, at least one day and a start time before it can go live';
  end if;

  update public.deals
     set status = 'live', last_confirmed_at = now(), approved_by = auth.uid(), reject_reason = null
   where id = p_deal_id
  returning * into v_deal;
  return v_deal;
end;
$$;

create function public.reject_deal(p_deal_id uuid, p_reason text)
returns public.deals
language plpgsql set search_path = public as $$
declare
  v_deal public.deals;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not private.is_admin() then
    raise exception using errcode = 'PT403', message = 'admins only';
  end if;
  if v_reason is null or length(v_reason) > 500 then
    raise exception using errcode = '22023', message = 'p_reason is required (max 500 characters)';
  end if;
  update public.deals
     set status = 'rejected', reject_reason = v_reason
   where id = p_deal_id
  returning * into v_deal;
  if not found then
    raise exception using errcode = 'PT404', message = 'deal not found';
  end if;
  return v_deal;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on function
  public.deals_for_night(text, date), public.deals_tonight(text),
  public.log_deal_event(uuid, public.deal_event_type), public.confirm_18(),
  public.confirm_deal(uuid, boolean), public.approve_deal(uuid, boolean), public.reject_deal(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.deals_for_night(text, date), public.deals_tonight(text),
  public.log_deal_event(uuid, public.deal_event_type)
to anon, authenticated, service_role;

grant execute on function
  public.confirm_18(), public.confirm_deal(uuid, boolean),
  public.approve_deal(uuid, boolean), public.reject_deal(uuid, text)
to authenticated, service_role;
