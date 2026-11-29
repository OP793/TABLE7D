-- A student adding a deal at a venue we don't have yet sends the venue's name, area and map pin
-- with the deal. That waits as a venue request on the draft; nothing is public. When an admin
-- approves the deal, approve_deal creates the venue (or reuses one with the same name) and links
-- every draft from that submission to it, in one step.

create table public.venue_requests (
  id            uuid primary key default gen_random_uuid(),
  city_id       text not null references public.cities (id),
  name          text not null check (length(btrim(name)) between 2 and 120),
  area          text check (length(area) <= 60),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  requested_by  uuid references auth.users (id) on delete set null,
  -- Set when an approval turns the request into a venue.
  venue_id      uuid references public.venues (id) on delete set null,
  created_at    timestamptz not null default now()
);

alter table public.deals
  add column venue_request_id uuid references public.venue_requests (id) on delete set null;
create index deals_venue_request_idx on public.deals (venue_request_id) where venue_request_id is not null;

-- Written only by extract-deal (service role). Admins read them in the review queue.
revoke all on table public.venue_requests from public, anon, authenticated;
grant all on table public.venue_requests to service_role;
grant select on table public.venue_requests to authenticated;
alter table public.venue_requests enable row level security;
create policy "Admins read venue requests" on public.venue_requests
  for select to authenticated using ((select private.is_admin()));

-- The venue for a request: the one already made from it, an existing venue in the city with the
-- same name (ignoring case and spacing), or a new one. Links the request's waiting drafts to it.
create function private.venue_for_request(p_request_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_request public.venue_requests;
  v_venue_id uuid;
  v_base text;
  v_slug text;
  v_n integer := 1;
begin
  if not private.is_admin() then
    raise exception using errcode = 'PT403', message = 'admins only';
  end if;
  select * into v_request from public.venue_requests where id = p_request_id for update;
  if not found then
    return null;
  end if;

  v_venue_id := v_request.venue_id;
  if v_venue_id is null then
    select v.id into v_venue_id from public.venues v
     where v.city_id = v_request.city_id
       and lower(btrim(regexp_replace(v.name, '\s+', ' ', 'g')))
         = lower(btrim(regexp_replace(v_request.name, '\s+', ' ', 'g')))
     limit 1;
  end if;
  if v_venue_id is null then
    v_base := private.slugify(v_request.name);
    if v_base = '' then v_base := 'venue'; end if;
    v_slug := v_base;
    while exists (select 1 from public.venues v where v.city_id = v_request.city_id and v.slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.venues (city_id, name, slug, area, lat, lng)
    values (v_request.city_id, btrim(regexp_replace(v_request.name, '\s+', ' ', 'g')), v_slug,
            nullif(btrim(v_request.area), ''), v_request.lat, v_request.lng)
    returning id into v_venue_id;
  end if;

  update public.venue_requests set venue_id = v_venue_id where id = p_request_id;
  update public.deals set venue_id = v_venue_id
   where venue_request_id = p_request_id and venue_id is null;
  return v_venue_id;
end;
$$;

revoke execute on function private.venue_for_request(uuid) from public, anon;
grant execute on function private.venue_for_request(uuid) to authenticated, service_role;

-- Same as before, plus: a draft with a venue request and no venue gets its venue on approval.
create or replace function public.approve_deal(p_deal_id uuid, p_override boolean default false)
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
  if v_deal.start_time is null or cardinality(v_deal.days_of_week) = 0 then
    raise exception using
      errcode = 'PT409',
      message = 'deal needs a venue, at least one day and a start time before it can go live';
  end if;
  if v_deal.venue_id is null and v_deal.venue_request_id is not null then
    v_deal.venue_id := private.venue_for_request(v_deal.venue_request_id);
  end if;
  if v_deal.venue_id is null then
    raise exception using
      errcode = 'PT409',
      message = 'deal needs a venue, at least one day and a start time before it can go live';
  end if;

  update public.deals
     set status = 'live', venue_id = v_deal.venue_id, last_confirmed_at = now(),
         approved_by = auth.uid(), reject_reason = null
   where id = p_deal_id
  returning * into v_deal;
  return v_deal;
end;
$$;
