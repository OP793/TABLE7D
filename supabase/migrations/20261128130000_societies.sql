-- NCL Deals: student societies, their events, and saved pub crawl plans.
-- Any signed-in user can register a society and becomes its owner. Society pages are public at
-- once, marked unverified until an admin verifies them; admins can hide a society.
-- Crawl plans are written by the plan-crawl edge function, private to their creator until shared.

create type public.society_status as enum ('active', 'hidden');
create type public.society_role as enum ('owner', 'committee');
create type public.event_status as enum ('scheduled', 'cancelled');
create type public.crawl_source as enum ('ai', 'fallback');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.societies (
  id                uuid primary key default gen_random_uuid(),
  city_id           text not null references public.cities (id),
  name              text not null check (length(btrim(name)) between 2 and 80),
  slug              text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  university        text check (length(university) <= 80),
  description       text check (length(description) <= 1000),
  instagram_handle  text check (instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  website           text check (website ~ '^https?://' and length(website) <= 300),
  verified          boolean not null default false,
  status            public.society_status not null default 'active',
  is_demo           boolean not null default false,
  created_at        timestamptz not null default now(),
  unique (city_id, slug)
);

-- Who runs a society. Never public: users see only their own memberships.
create table public.society_members (
  society_id  uuid not null references public.societies (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  role        public.society_role not null default 'committee',
  created_at  timestamptz not null default now(),
  primary key (society_id, user_id)
);
create index society_members_user_idx on public.society_members (user_id);

-- A saved crawl: an ordered snapshot of stops (venue + deal + times), so it still reads the same
-- after deals change. Only the plan-crawl edge function (service role) creates them.
create table public.pub_crawls (
  id            uuid primary key default gen_random_uuid(),
  created_by    uuid not null references public.profiles (id) on delete cascade,
  city_id       text not null references public.cities (id),
  night_date    date not null,
  title         text not null check (length(btrim(title)) between 1 and 80),
  summary       text check (length(summary) <= 500),
  stops         jsonb not null check (jsonb_typeof(stops) = 'array'),
  safety_tips   text[] not null default '{}',
  preferences   jsonb not null default '{}'::jsonb,
  generated_by  public.crawl_source not null,
  is_public     boolean not null default false,
  created_at    timestamptz not null default now()
);
create index pub_crawls_owner_idx on public.pub_crawls (created_by, created_at);

create table public.society_events (
  id             uuid primary key default gen_random_uuid(),
  society_id     uuid not null references public.societies (id) on delete cascade,
  title          text not null check (length(btrim(title)) between 2 and 120),
  description    text check (length(description) <= 2000),
  starts_at      timestamptz not null,
  ends_at        timestamptz,
  venue_id       uuid references public.venues (id) on delete set null,
  meeting_point  text check (length(meeting_point) <= 200),
  ticket_url     text check (ticket_url ~ '^https?://' and length(ticket_url) <= 300),
  crawl_id       uuid references public.pub_crawls (id) on delete set null,
  status         public.event_status not null default 'scheduled',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index society_events_society_time_idx on public.society_events (society_id, starts_at);
create index society_events_time_idx on public.society_events (starts_at);

-- New or moved events must start between an hour ago and a year ahead, and last at most 3 days.
create function private.society_events_before_write() returns trigger
language plpgsql set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at)
     and (new.starts_at < now() - interval '1 hour' or new.starts_at > now() + interval '1 year') then
    raise exception using errcode = '22023', message = 'starts_at must be between now and a year ahead';
  end if;
  if new.ends_at is not null and new.ends_at > new.starts_at + interval '3 days' then
    raise exception using errcode = '22023', message = 'an event can last at most 3 days';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger society_events_before_write
  before insert or update on public.society_events
  for each row execute function private.society_events_before_write();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function private.is_society_member(p_society_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.society_members where society_id = p_society_id and user_id = auth.uid()
  );
$$;

create function private.is_society_owner(p_society_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.society_members
     where society_id = p_society_id and user_id = auth.uid() and role = 'owner'
  );
$$;

create function private.slugify(p_text text) returns text
language sql immutable set search_path = public as $$
  select trim(both '-' from regexp_replace(
           regexp_replace(replace(lower(coalesce(p_text, '')), '&', ' and '), '[''’`]', '', 'g'),
           '[^a-z0-9]+', '-', 'g'));
$$;

-- ---------------------------------------------------------------------------
-- Privileges and row level security
-- ---------------------------------------------------------------------------
revoke all on table public.societies, public.society_members, public.society_events, public.pub_crawls
  from anon, authenticated;
grant all on table public.societies, public.society_members, public.society_events, public.pub_crawls
  to service_role;

grant select on public.societies to anon, authenticated;
grant update (name, university, description, instagram_handle, website) on public.societies to authenticated;
grant delete on public.societies to authenticated;
grant select on public.society_members to authenticated;
grant select on public.society_events to anon, authenticated;
grant insert (society_id, title, description, starts_at, ends_at, venue_id, meeting_point, ticket_url, crawl_id)
  on public.society_events to authenticated;
grant update (title, description, starts_at, ends_at, venue_id, meeting_point, ticket_url, crawl_id, status)
  on public.society_events to authenticated;
grant delete on public.society_events to authenticated;
grant select on public.pub_crawls to anon, authenticated;
grant update (title, is_public) on public.pub_crawls to authenticated;
grant delete on public.pub_crawls to authenticated;

alter table public.societies       enable row level security;
alter table public.society_members enable row level security;
alter table public.society_events  enable row level security;
alter table public.pub_crawls      enable row level security;

-- societies: public while active; members and admins also see hidden ones. Owners edit their
-- profile (column grants keep verified/status out of reach); admins moderate via moderate_society.
create policy "Active societies are public" on public.societies
  for select to anon, authenticated using (status = 'active');
create policy "Members and admins see their societies" on public.societies
  for select to authenticated using (private.is_society_member(id) or (select private.is_admin()));
create policy "Owners and admins edit societies" on public.societies
  for update to authenticated
  using (private.is_society_owner(id) or (select private.is_admin()))
  with check (private.is_society_owner(id) or (select private.is_admin()));
create policy "Owners and admins delete societies" on public.societies
  for delete to authenticated using (private.is_society_owner(id) or (select private.is_admin()));

create policy "Users see their own society memberships" on public.society_members
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_admin()));

-- society_events: public for active societies; that society's members (and admins) write them.
-- An attached crawl must already be public, so everyone who sees the event can open it.
create policy "Events of active societies are public" on public.society_events
  for select to anon, authenticated
  using (exists (select 1 from public.societies s where s.id = society_id and s.status = 'active'));
create policy "Members and admins see their society's events" on public.society_events
  for select to authenticated using (private.is_society_member(society_id) or (select private.is_admin()));
create policy "Members add events" on public.society_events
  for insert to authenticated
  with check (
    private.is_society_member(society_id)
    and (crawl_id is null or exists (select 1 from public.pub_crawls c where c.id = crawl_id and c.is_public))
  );
create policy "Members and admins edit events" on public.society_events
  for update to authenticated
  using (private.is_society_member(society_id) or (select private.is_admin()))
  with check (
    (private.is_society_member(society_id) or (select private.is_admin()))
    and (crawl_id is null or exists (select 1 from public.pub_crawls c where c.id = crawl_id and c.is_public))
  );
create policy "Members and admins delete events" on public.society_events
  for delete to authenticated using (private.is_society_member(society_id) or (select private.is_admin()));

-- pub_crawls: the creator sees and shares their own; shared ones are public.
create policy "Shared crawls are public" on public.pub_crawls
  for select to anon, authenticated using (is_public);
create policy "Creators and admins see their crawls" on public.pub_crawls
  for select to authenticated using (created_by = (select auth.uid()) or (select private.is_admin()));
create policy "Creators share and rename their crawls" on public.pub_crawls
  for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "Creators delete their crawls" on public.pub_crawls
  for delete to authenticated using (created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
-- Signed in (anonymous is fine). The caller becomes the owner. At most 3 societies per person.
create function public.register_society(
  p_city text,
  p_name text,
  p_university text default null,
  p_description text default null,
  p_instagram text default null,
  p_website text default null
)
returns public.societies
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
  v_instagram text := nullif(ltrim(btrim(coalesce(p_instagram, '')), '@'), '');
  v_website text := nullif(btrim(coalesce(p_website, '')), '');
  v_base text;
  v_slug text;
  v_n integer := 1;
  v_society public.societies;
begin
  if v_uid is null then
    raise exception using errcode = 'PT401', message = 'sign in first';
  end if;
  if not exists (select 1 from public.cities where id = p_city) then
    raise exception using errcode = 'PT404', message = format('unknown city: %s', p_city);
  end if;
  if v_name is null or length(v_name) not between 2 and 80 then
    raise exception using errcode = '22023', message = 'name must be 2 to 80 characters';
  end if;
  if length(p_university) > 80 or length(p_description) > 1000 then
    raise exception using errcode = '22023', message = 'university max 80 characters, description max 1000';
  end if;
  if v_instagram is not null and v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then
    raise exception using errcode = '22023', message = 'instagram must be a handle like "ncl_hiking"';
  end if;
  if v_website is not null and (v_website !~ '^https?://' or length(v_website) > 300) then
    raise exception using errcode = '22023', message = 'website must start with http:// or https://';
  end if;
  if (select count(*) from public.society_members where user_id = v_uid and role = 'owner') >= 3 then
    raise exception using errcode = 'PT409', message = 'you can register at most 3 societies';
  end if;

  v_base := private.slugify(v_name);
  if v_base = '' then
    raise exception using errcode = '22023', message = 'name needs some letters or numbers';
  end if;
  v_slug := v_base;
  while exists (select 1 from public.societies where city_id = p_city and slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;

  insert into public.societies (city_id, name, slug, university, description, instagram_handle, website)
  values (p_city, v_name, v_slug, nullif(btrim(p_university), ''), nullif(btrim(p_description), ''),
          v_instagram, v_website)
  returning * into v_society;
  insert into public.society_members (society_id, user_id, role) values (v_society.id, v_uid, 'owner');
  return v_society;
end;
$$;

-- Admins only: verify, unverify, hide or restore a society.
create function public.moderate_society(
  p_society_id uuid,
  p_verified boolean default null,
  p_status public.society_status default null
)
returns public.societies
language plpgsql security definer set search_path = public as $$
declare
  v_society public.societies;
begin
  if not private.is_admin() then
    raise exception using errcode = 'PT403', message = 'admins only';
  end if;
  update public.societies
     set verified = coalesce(p_verified, verified), status = coalesce(p_status, status)
   where id = p_society_id
  returning * into v_society;
  if not found then
    raise exception using errcode = 'PT404', message = 'society not found';
  end if;
  return v_society;
end;
$$;

-- Upcoming events in a city (optionally one society), soonest first. Anyone can call it.
create function public.upcoming_events(p_city text, p_society_id uuid default null, p_limit integer default 50)
returns table (
  event_id uuid, society_id uuid, society_name text, society_slug text, society_verified boolean,
  title text, description text, starts_at timestamptz, ends_at timestamptz, status public.event_status,
  venue_id uuid, venue_name text, area text, lat double precision, lng double precision,
  meeting_point text, ticket_url text, crawl_id uuid
)
language sql stable set search_path = public as $$
  select e.id, s.id, s.name, s.slug, s.verified,
         e.title, e.description, e.starts_at, e.ends_at, e.status,
         v.id, v.name, v.area, v.lat, v.lng,
         e.meeting_point, e.ticket_url, e.crawl_id
    from public.society_events e
    join public.societies s on s.id = e.society_id
    left join public.venues v on v.id = e.venue_id
   where s.city_id = p_city
     and s.status = 'active'
     and (p_society_id is null or s.id = p_society_id)
     and coalesce(e.ends_at, e.starts_at + interval '4 hours') > now()
   order by e.starts_at, e.title
   limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

revoke execute on function
  public.register_society(text, text, text, text, text, text),
  public.moderate_society(uuid, boolean, public.society_status),
  public.upcoming_events(text, uuid, integer)
from public, anon, authenticated;
grant execute on function public.upcoming_events(text, uuid, integer) to anon, authenticated, service_role;
grant execute on function
  public.register_society(text, text, text, text, text, text),
  public.moderate_society(uuid, boolean, public.society_status)
to authenticated, service_role;
