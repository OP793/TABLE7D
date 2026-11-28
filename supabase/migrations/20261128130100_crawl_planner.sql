-- NCL Deals: database support for the plan-crawl edge function. Service role only.

-- Every plan-crawl call (rate limiting + debugging), like extraction_jobs for posters.
create table public.crawl_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  status        public.extraction_status not null default 'pending',
  raw_response  jsonb,
  created_at    timestamptz not null default now()
);
create index crawl_requests_user_time_idx on public.crawl_requests (user_id, created_at);
create index crawl_requests_time_idx on public.crawl_requests (created_at);

revoke all on table public.crawl_requests from anon, authenticated;
grant all on table public.crawl_requests to service_role;
grant select on public.crawl_requests to authenticated;
alter table public.crawl_requests enable row level security;
create policy "Users read their own crawl requests, admins read all" on public.crawl_requests
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

-- All AI calls in the last hour (poster reads + crawl plans): one shared budget cap.
create function private.ai_calls_last_hour() returns bigint
language sql stable set search_path = public as $$
  select (select count(*) from public.extraction_jobs where created_at > now() - interval '1 hour')
       + (select count(*) from public.crawl_requests where created_at > now() - interval '1 hour');
$$;

-- Same as before (20 per user per hour), but the global cap now counts crawl plans too, and both
-- claim functions share one lock so the cap can't be overshot by parallel calls.
create or replace function public.claim_extraction_job(p_user_id uuid, p_image_path text)
returns uuid
language plpgsql set search_path = public as $$
declare
  v_id uuid;
  v_user_count integer;
  v_oldest timestamptz;
begin
  if p_user_id is null then
    raise exception using errcode = '22023', message = 'p_user_id is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('ncl-deals:ai-calls'));

  select count(*)::integer, min(created_at) into v_user_count, v_oldest
    from public.extraction_jobs
   where user_id = p_user_id and created_at > now() - interval '1 hour';
  if v_user_count >= 20 then
    raise exception using
      errcode = 'PT429',
      message = 'rate limit: 20 poster reads per hour',
      detail = greatest(1, ceil(extract(epoch from (v_oldest + interval '1 hour' - now()))))::integer::text;
  end if;
  if private.ai_calls_last_hour() >= 300 then
    raise exception using
      errcode = 'PT429',
      message = 'poster reading is busy right now, try again in a few minutes',
      detail = '300';
  end if;

  insert into public.extraction_jobs (user_id, image_path) values (p_user_id, p_image_path)
  returning id into v_id;
  return v_id;
end;
$$;

-- 10 crawl plans per user per hour, inside the shared 300-per-hour cap. Returns the request id.
create function public.claim_crawl_request(p_user_id uuid)
returns uuid
language plpgsql set search_path = public as $$
declare
  v_id uuid;
  v_user_count integer;
  v_oldest timestamptz;
begin
  if p_user_id is null then
    raise exception using errcode = '22023', message = 'p_user_id is required';
  end if;
  perform pg_advisory_xact_lock(hashtext('ncl-deals:ai-calls'));

  select count(*)::integer, min(created_at) into v_user_count, v_oldest
    from public.crawl_requests
   where user_id = p_user_id and created_at > now() - interval '1 hour';
  if v_user_count >= 10 then
    raise exception using
      errcode = 'PT429',
      message = 'rate limit: 10 crawl plans per hour',
      detail = greatest(1, ceil(extract(epoch from (v_oldest + interval '1 hour' - now()))))::integer::text;
  end if;
  if private.ai_calls_last_hour() >= 300 then
    raise exception using
      errcode = 'PT429',
      message = 'the crawl planner is busy right now, try again in a few minutes',
      detail = '300';
  end if;

  insert into public.crawl_requests (user_id) values (p_user_id) returning id into v_id;
  return v_id;
end;
$$;

-- Deals a crawl may use on a night: the normal listing, minus anything with compliance flags
-- (even if an admin approved it with an override) and venues without map coordinates.
create function public.crawl_candidates(p_city text, p_night date)
returns setof public.deal_listing
language sql stable set search_path = public as $$
  select l.*
    from private.deals_at(p_city, p_night, now()) l
    join public.deals d on d.id = l.deal_id
   where cardinality(d.compliance_flags) = 0
     and l.lat is not null
     and l.lng is not null;
$$;

revoke execute on function public.claim_crawl_request(uuid), public.crawl_candidates(text, date)
  from public, anon, authenticated;
grant execute on function public.claim_crawl_request(uuid), public.crawl_candidates(text, date)
  to service_role;
