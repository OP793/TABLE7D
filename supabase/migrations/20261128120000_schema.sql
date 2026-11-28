-- NCL Deals: core schema.
-- Prices are integer pence. All night logic uses the city's timezone (see the RPC migration).

create extension if not exists pg_trgm with schema extensions;

-- Internal helpers live here. This schema is not exposed through the Data API.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('student', 'venue_staff', 'admin');
create type public.deal_category as enum ('drinks', 'food', 'entry', 'other');
create type public.deal_source as enum ('poster', 'post_text', 'venue', 'manual');
create type public.deal_status as enum ('draft', 'live', 'needs_recheck', 'rejected', 'expired');
create type public.checkin_status as enum ('pending', 'redeemed', 'expired');
create type public.deal_event_type as enum ('view', 'save');
create type public.extraction_status as enum ('pending', 'succeeded', 'failed');

-- ---------------------------------------------------------------------------
-- Places
-- ---------------------------------------------------------------------------
create table public.cities (
  id          text primary key check (id ~ '^[a-z][a-z0-9-]{1,39}$'),
  name        text not null check (length(btrim(name)) between 1 and 80),
  timezone    text not null default 'Europe/London',
  centre_lat  double precision not null check (centre_lat between -90 and 90),
  centre_lng  double precision not null check (centre_lng between -180 and 180)
);

create function private.validate_city_timezone() returns trigger
language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'unknown timezone: %', new.timezone using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger cities_validate_timezone
  before insert or update of timezone on public.cities
  for each row execute function private.validate_city_timezone();

create table public.venues (
  id                uuid primary key default gen_random_uuid(),
  city_id           text not null references public.cities (id),
  name              text not null check (length(btrim(name)) between 1 and 120),
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  area              text check (length(area) <= 60),
  address           text check (length(address) <= 200),
  lat               double precision check (lat between -90 and 90),
  lng               double precision check (lng between -180 and 180),
  instagram_handle  text check (instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  website           text check (website ~ '^https?://'),
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (city_id, slug)
);
create index venues_city_idx on public.venues (city_id);
create index venues_name_trgm_idx on public.venues using gin (name extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  display_name     text check (length(display_name) <= 60),
  role             public.user_role not null default 'student',
  confirmed_18_at  timestamptz,
  created_at       timestamptz not null default now()
);

-- Every new auth user (including anonymous sign-ins) gets a student profile.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''), 60))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Backfill users that signed up before this migration.
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;

create table public.venue_staff (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  venue_id    uuid not null references public.venues (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, venue_id)
);
create index venue_staff_venue_idx on public.venue_staff (venue_id);

-- ---------------------------------------------------------------------------
-- Deals
-- ---------------------------------------------------------------------------
-- Every call to the extract-deal edge function (rate limiting + debugging).
create table public.extraction_jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  image_path    text,
  status        public.extraction_status not null default 'pending',
  raw_response  jsonb,
  created_at    timestamptz not null default now()
);
create index extraction_jobs_user_time_idx on public.extraction_jobs (user_id, created_at);
create index extraction_jobs_time_idx on public.extraction_jobs (created_at);

create table public.deals (
  id                 uuid primary key default gen_random_uuid(),
  -- Null only while a draft waits for an admin to create or pick its venue.
  venue_id           uuid references public.venues (id) on delete cascade,
  title              text not null check (length(btrim(title)) between 1 and 120),
  description        text check (length(description) <= 1000),
  category           public.deal_category not null default 'drinks',
  price_pence        integer check (price_pence between 0 and 100000),
  items              text[] not null default '{}' check (cardinality(items) <= 20),
  -- ISO weekdays: 1 = Monday ... 7 = Sunday.
  days_of_week       smallint[] not null default '{}'
                       check (days_of_week <@ '{1,2,3,4,5,6,7}'::smallint[]),
  start_time         time,
  -- end_time < start_time means the deal runs past midnight; null means "until close".
  end_time           time,
  valid_from         date not null default current_date,
  valid_until        date,
  source_type        public.deal_source not null default 'manual',
  source_image_path  text,
  extraction_job_id  uuid references public.extraction_jobs (id) on delete set null,
  status             public.deal_status not null default 'draft',
  compliance_flags   text[] not null default '{}' check (compliance_flags <@ array[
                       'unlimited_alcohol_fixed_price',
                       'drinking_game_or_speed_drinking',
                       'reward_for_drinking_within_24h',
                       'glamorises_drunkenness',
                       'discriminatory',
                       'not_fixed_price'
                     ]::text[]),
  reject_reason      text check (length(reject_reason) <= 500),
  last_confirmed_at  timestamptz,
  created_by         uuid references public.profiles (id) on delete set null,
  approved_by        uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint deals_valid_range check (valid_until is null or valid_until >= valid_from),
  -- A deal can only be listed once it has a venue, at least one night and a start time.
  constraint deals_complete_when_listed check (
    status not in ('live', 'needs_recheck')
    or (venue_id is not null and start_time is not null and cardinality(days_of_week) > 0)
  )
);
create index deals_venue_idx on public.deals (venue_id);
create index deals_live_idx on public.deals (venue_id) where status = 'live';
create index deals_created_by_idx on public.deals (created_by);

-- End users (anon/authenticated API roles) can only ever create drafts, as themselves.
-- Seeds, the service role and admin RPCs are not affected.
create function private.deals_before_write() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and current_user in ('anon', 'authenticated') then
    new.status            := 'draft';
    new.created_by        := auth.uid();
    new.approved_by       := null;
    new.last_confirmed_at := null;
    new.reject_reason     := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger deals_before_write
  before insert or update on public.deals
  for each row execute function private.deals_before_write();

-- Paid placement only changes ORDER in results, never which deals appear.
create table public.featured_slots (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid not null references public.venues (id) on delete cascade,
  iso_dow     smallint not null check (iso_dow between 1 and 7),
  starts_on   date not null,
  ends_on     date not null,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index featured_slots_venue_idx on public.featured_slots (venue_id);

-- "Is this deal still on?" votes, one per user per deal per night.
create table public.confirmations (
  id          uuid primary key default gen_random_uuid(),
  deal_id     uuid not null references public.deals (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  still_on    boolean not null,
  night_date  date not null,
  created_at  timestamptz not null default now(),
  unique (deal_id, user_id, night_date)
);
create index confirmations_deal_time_idx on public.confirmations (deal_id, created_at);
create index confirmations_user_idx on public.confirmations (user_id);

-- ---------------------------------------------------------------------------
-- Show at the bar
-- ---------------------------------------------------------------------------
create table public.checkins (
  id           uuid primary key default gen_random_uuid(),
  deal_id      uuid not null references public.deals (id) on delete cascade,
  venue_id     uuid not null references public.venues (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  code         text not null check (code ~ '^[0-9]{4}$'),
  status       public.checkin_status not null default 'pending',
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default (now() + interval '15 minutes'),
  redeemed_at  timestamptz
);
-- Codes are unique among pending codes at a venue; one pending code per user per deal.
create unique index checkins_pending_code_per_venue on public.checkins (venue_id, code) where status = 'pending';
create unique index checkins_one_pending_per_user_deal on public.checkins (user_id, deal_id) where status = 'pending';
create index checkins_user_idx on public.checkins (user_id);
create index checkins_deal_idx on public.checkins (deal_id);

-- Written on redeem. Deliberately has NO user columns: this is what venues see and what Realtime streams.
create table public.checkin_events (
  id          uuid primary key default gen_random_uuid(),
  venue_id    uuid not null references public.venues (id) on delete cascade,
  deal_id     uuid references public.deals (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index checkin_events_venue_time_idx on public.checkin_events (venue_id, created_at);
create index checkin_events_deal_idx on public.checkin_events (deal_id);

create table public.deal_events (
  id          uuid primary key default gen_random_uuid(),
  deal_id     uuid not null references public.deals (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  type        public.deal_event_type not null,
  created_at  timestamptz not null default now()
);
create index deal_events_deal_time_idx on public.deal_events (deal_id, created_at);
create index deal_events_user_idx on public.deal_events (user_id);
