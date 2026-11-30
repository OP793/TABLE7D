-- Usage numbers for the admin Stats tab, from data the app already records: guest and email
-- accounts, deal views, check-ins, poster scans and pub crawls. Admins only.
--
-- People who only browse are counted in views but not as people: the app only creates a (guest)
-- account when someone acts (checks in, scans, plans a crawl). Admins and venue staff aren't
-- counted as people.

create function public.admin_stats(p_days integer default 14)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 90);
  v_today date := (now() at time zone 'Europe/London')::date;
  v_from date := v_today - (v_days - 1);
  v_week timestamptz := now() - interval '7 days';
begin
  if not private.is_admin() then
    raise exception using errcode = 'PT403', message = 'admins only';
  end if;

  return jsonb_build_object(
    'days', v_days,
    'totals', (
      select jsonb_build_object(
        'people', count(*),
        'guests', count(*) filter (where u.is_anonymous),
        'new_today', count(*) filter (where (u.created_at at time zone 'Europe/London')::date = v_today),
        'new_7d', count(*) filter (where u.created_at >= v_week),
        'active_7d', (
          select count(distinct a.user_id) from (
            select user_id from public.deal_events where created_at >= v_week
            union all select user_id from public.checkins where created_at >= v_week
            union all select user_id from public.extraction_jobs where created_at >= v_week
            union all select user_id from public.crawl_requests where created_at >= v_week
            union all select user_id from public.confirmations where created_at >= v_week
          ) a join public.profiles p on p.id = a.user_id and p.role = 'student'
        ),
        'views', (select count(*) from public.deal_events where type = 'view'),
        'views_7d', (select count(*) from public.deal_events where type = 'view' and created_at >= v_week),
        'checkins', (select count(*) from public.checkins),
        'redeemed', (select count(*) from public.checkins where status = 'redeemed'),
        'scans', (select count(*) from public.extraction_jobs where status = 'succeeded'),
        'crawls', (select count(*) from public.pub_crawls),
        'live_deals', (select count(*) from public.deals where status = 'live')
      )
      from auth.users u join public.profiles p on p.id = u.id
      where p.role = 'student'
    ),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'new_people', (
          select count(*) from auth.users u join public.profiles p on p.id = u.id and p.role = 'student'
           where (u.created_at at time zone 'Europe/London')::date = d.day
        ),
        'active_people', (
          select count(distinct a.user_id) from (
            select user_id, created_at from public.deal_events
            union all select user_id, created_at from public.checkins
            union all select user_id, created_at from public.extraction_jobs
            union all select user_id, created_at from public.crawl_requests
            union all select user_id, created_at from public.confirmations
          ) a join public.profiles p on p.id = a.user_id and p.role = 'student'
           where (a.created_at at time zone 'Europe/London')::date = d.day
        ),
        'views', (
          select count(*) from public.deal_events
           where type = 'view' and (created_at at time zone 'Europe/London')::date = d.day
        ),
        'checkins', (
          select count(*) from public.checkins where (created_at at time zone 'Europe/London')::date = d.day
        ),
        'scans', (
          select count(*) from public.extraction_jobs
           where status = 'succeeded' and (created_at at time zone 'Europe/London')::date = d.day
        ),
        'crawls', (
          select count(*) from public.pub_crawls where (created_at at time zone 'Europe/London')::date = d.day
        )
      ) order by d.day), '[]'::jsonb)
      from (select gs::date as day from generate_series(v_from, v_today, interval '1 day') as gs) d
    ),
    'top_deals', (
      select coalesce(jsonb_agg(t order by t.views desc, t.checkins desc), '[]'::jsonb)
      from (
        select dl.id as deal_id, dl.title, v.name as venue, v.city_id as city,
               count(*) filter (where e.type = 'view') as views,
               (select count(*) from public.checkins c where c.deal_id = dl.id and c.created_at >= v_week) as checkins
          from public.deal_events e
          join public.deals dl on dl.id = e.deal_id
          join public.venues v on v.id = dl.venue_id
         where e.created_at >= v_week
         group by dl.id, dl.title, v.name, v.city_id
         order by views desc
         limit 10
      ) t
    ),
    'cities', (
      select coalesce(jsonb_agg(c order by c.views_7d desc), '[]'::jsonb)
      from (
        select v.city_id as city, count(*) as views_7d
          from public.deal_events e
          join public.deals dl on dl.id = e.deal_id
          join public.venues v on v.id = dl.venue_id
         where e.type = 'view' and e.created_at >= v_week
         group by v.city_id
      ) c
    )
  );
end;
$$;

revoke execute on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;
