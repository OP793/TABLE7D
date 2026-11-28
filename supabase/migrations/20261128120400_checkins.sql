-- NCL Deals: "show at the bar" check-ins and venue stats.
-- Students get a 4-digit code; venue staff redeem it; a user-free checkin_events row is written
-- and streamed over Realtime to that venue's dashboard.

-- Authed + 18+; the deal must be on tonight. One pending code per user per deal (asking again
-- returns the same code). Codes are unique among pending codes at the venue and last 15 minutes.
create function public.start_checkin(p_deal_id uuid)
returns table (checkin_id uuid, code text, expires_at timestamptz, deal_title text, venue_name text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_deal record;
  v_row public.checkins;
begin
  if v_uid is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  if not private.is_18_confirmed() then
    raise exception using errcode = 'PT403', message = 'confirm you are 18+ first';
  end if;
  if p_deal_id is null then
    raise exception using errcode = '22023', message = 'p_deal_id is required';
  end if;

  select d.id, d.title, d.venue_id, v.name as venue_name, c.id as city_id, c.timezone
    into v_deal
    from public.deals d
    join public.venues v on v.id = d.venue_id
    join public.cities c on c.id = v.city_id
   where d.id = p_deal_id and d.status = 'live';
  if not found then
    raise exception using errcode = 'PT404', message = 'deal not found';
  end if;
  if not exists (
    select 1 from private.deals_at(v_deal.city_id, private.night_date(v_deal.timezone, now()), now()) l
     where l.deal_id = p_deal_id
  ) then
    raise exception using errcode = 'PT409', message = 'this deal is not on tonight';
  end if;

  -- Free up codes that timed out at this venue.
  update public.checkins ck set status = 'expired'
   where ck.venue_id = v_deal.venue_id and ck.status = 'pending' and ck.expires_at <= now();

  select * into v_row from public.checkins ck
   where ck.user_id = v_uid and ck.deal_id = p_deal_id and ck.status = 'pending';

  if not found then
    for attempt in 1..25 loop
      begin
        insert into public.checkins (deal_id, venue_id, user_id, code)
        values (p_deal_id, v_deal.venue_id, v_uid, lpad(floor(random() * 10000)::integer::text, 4, '0'))
        returning * into v_row;
        exit;
      exception when unique_violation then
        -- The code is taken at this venue, or a parallel request already made one: look, then retry.
        select * into v_row from public.checkins ck
         where ck.user_id = v_uid and ck.deal_id = p_deal_id and ck.status = 'pending';
        exit when found;
      end;
    end loop;
    if v_row.id is null then
      raise exception using errcode = 'PT503', message = 'could not allocate a code, try again';
    end if;
  end if;

  return query select v_row.id, v_row.code, v_row.expires_at, v_deal.title, v_deal.venue_name;
end;
$$;

-- Staff of that venue (or an admin) only. The code must be pending, unexpired and for a deal at
-- that venue. Writes a checkin_events row with NO user id and returns the deal title.
create function public.redeem_checkin(p_venue_id uuid, p_code text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_deal_id uuid;
  v_title text;
begin
  if auth.uid() is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  if p_venue_id is null or p_code is null or p_code !~ '^[0-9]{4}$' then
    raise exception using errcode = '22023', message = 'p_venue_id and a 4-digit p_code are required';
  end if;
  if not (private.is_staff_of(p_venue_id) or private.is_admin()) then
    raise exception using errcode = 'PT403', message = 'only staff of this venue can redeem codes';
  end if;

  update public.checkins ck
     set status = 'redeemed', redeemed_at = now()
   where ck.venue_id = p_venue_id
     and ck.code = p_code
     and ck.status = 'pending'
     and ck.expires_at > now()
     and exists (select 1 from public.deals d where d.id = ck.deal_id and d.venue_id = p_venue_id)
  returning ck.deal_id into v_deal_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'code not found or expired';
  end if;

  insert into public.checkin_events (venue_id, deal_id) values (p_venue_id, v_deal_id);
  select d.title into v_title from public.deals d where d.id = v_deal_id;
  return v_title;
end;
$$;

-- Per night (06:00 -> 06:00 in the venue's city): views, saves and redeemed check-ins.
-- Counts only, never user ids. Staff of that venue or admins.
create function public.venue_stats(p_venue_id uuid, p_from date, p_to date)
returns table (night_date date, views integer, saves integer, redeemed integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
begin
  if auth.uid() is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  if p_venue_id is null or p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception using errcode = '22023', message = 'p_from..p_to must be a range of at most 366 nights';
  end if;
  if not (private.is_staff_of(p_venue_id) or private.is_admin()) then
    raise exception using errcode = 'PT403', message = 'only staff of this venue can see its stats';
  end if;
  select c.timezone into v_tz
    from public.venues v join public.cities c on c.id = v.city_id
   where v.id = p_venue_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'venue not found';
  end if;
  v_start := (p_from + time '06:00') at time zone v_tz;
  v_end := (p_to + 1 + time '06:00') at time zone v_tz;

  return query
    with nights as (
      select generate_series(p_from, p_to, interval '1 day')::date as night
    ),
    events as (
      select private.night_date(v_tz, e.created_at) as night, e.type
        from public.deal_events e
        join public.deals d on d.id = e.deal_id
       where d.venue_id = p_venue_id and e.created_at >= v_start and e.created_at < v_end
    ),
    redemptions as (
      select private.night_date(v_tz, ce.created_at) as night
        from public.checkin_events ce
       where ce.venue_id = p_venue_id and ce.created_at >= v_start and ce.created_at < v_end
    )
    select n.night,
           (select count(*) from events ev where ev.night = n.night and ev.type = 'view')::integer,
           (select count(*) from events ev where ev.night = n.night and ev.type = 'save')::integer,
           (select count(*) from redemptions r where r.night = n.night)::integer
      from nights n
     order by n.night;
end;
$$;

revoke execute on function
  public.start_checkin(uuid), public.redeem_checkin(uuid, text), public.venue_stats(uuid, date, date)
from public, anon, authenticated;
grant execute on function
  public.start_checkin(uuid), public.redeem_checkin(uuid, text), public.venue_stats(uuid, date, date)
to authenticated, service_role;
