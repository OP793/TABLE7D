-- NCL Deals: database support for the extract-deal edge function. Service role only.

-- Rate limit + job record in one atomic step: 20 calls per user per hour, plus a global cap
-- that protects the Anthropic budget (anonymous sign-ins make new users cheap).
-- Every call counts, whatever its outcome. Returns the new job id.
create function public.claim_extraction_job(p_user_id uuid, p_image_path text)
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
  -- One claim at a time, so concurrent requests cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtext('public.claim_extraction_job'));

  select count(*)::integer, min(created_at) into v_user_count, v_oldest
    from public.extraction_jobs
   where user_id = p_user_id and created_at > now() - interval '1 hour';
  if v_user_count >= 20 then
    raise exception using
      errcode = 'PT429',
      message = 'rate limit: 20 poster reads per hour',
      detail = greatest(1, ceil(extract(epoch from (v_oldest + interval '1 hour' - now()))))::integer::text;
  end if;

  if (select count(*) from public.extraction_jobs where created_at > now() - interval '1 hour') >= 300 then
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

-- Venue name normalised for matching: lower case, no apostrophes, no leading "the", single spaces.
create function private.venue_key(p_name text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(
           regexp_replace(
             regexp_replace(lower(btrim(p_name)), '[''’`]', '', 'g'),
             '^the\s+', ''),
           '\s+', ' ', 'g');
$$;

-- Best venue in a city for a name read off a poster: exact (normalised, case-insensitive) match
-- first, then pg_trgm similarity above a conservative threshold. No row = no confident match.
create function public.match_venue(p_city text, p_name text)
returns table (venue_id uuid, venue_name text, similarity real)
language sql stable set search_path = public as $$
  with candidates as (
    select v.id, v.name,
           case when private.venue_key(v.name) = private.venue_key(p_name) then 1::real
                else extensions.similarity(private.venue_key(v.name), private.venue_key(p_name))
           end as score
      from public.venues v
     where v.city_id = p_city
       and nullif(btrim(p_name), '') is not null
  )
  select c.id, c.name, c.score
    from candidates c
   where c.score >= 0.45
   order by c.score desc, c.name
   limit 1;
$$;

revoke execute on function public.claim_extraction_job(uuid, text), public.match_venue(text, text)
  from public, anon, authenticated;
grant execute on function public.claim_extraction_job(uuid, text), public.match_venue(text, text)
  to service_role;
