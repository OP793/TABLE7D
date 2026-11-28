-- NCL Deals: privileges, row level security, storage and realtime.
-- Approach: API roles start with no table privileges, get only the ones each table needs,
-- and RLS decides which rows. Writes to confirmations, checkins, deal_events, checkin_events
-- and extraction_jobs happen only inside RPCs or the edge function (service role).

-- ---------------------------------------------------------------------------
-- Policy helpers. SECURITY DEFINER so they can read profiles / venue_staff without
-- tripping those tables' own policies (no recursion). They only ever describe the caller.
-- ---------------------------------------------------------------------------
create function private.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

create function private.is_staff_of(p_venue_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.venue_staff where user_id = auth.uid() and venue_id = p_venue_id
  );
$$;

create function private.is_18_confirmed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and confirmed_18_at is not null
  );
$$;

-- ---------------------------------------------------------------------------
-- Table privileges
-- ---------------------------------------------------------------------------
revoke all on table
  public.cities, public.venues, public.featured_slots, public.profiles, public.venue_staff,
  public.deals, public.confirmations, public.checkins, public.checkin_events,
  public.deal_events, public.extraction_jobs
from anon, authenticated;

grant all on table
  public.cities, public.venues, public.featured_slots, public.profiles, public.venue_staff,
  public.deals, public.confirmations, public.checkins, public.checkin_events,
  public.deal_events, public.extraction_jobs
to service_role;

-- Public reference data. Writes are admin-only (RLS below).
grant select on public.cities, public.venues, public.featured_slots to anon, authenticated;
grant insert, update, delete on public.cities, public.venues, public.featured_slots to authenticated;

-- Deals: anyone reads live ones; signed-in users submit drafts (only these columns);
-- admins update/delete (RLS below).
grant select on public.deals to anon, authenticated;
grant insert (
  venue_id, title, description, category, price_pence, items, days_of_week,
  start_time, end_time, valid_from, valid_until, source_type, source_image_path
) on public.deals to authenticated;
grant update, delete on public.deals to authenticated;

-- Profiles: users can change their display name and nothing else (not role, not 18+).
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

grant select, insert, update, delete on public.venue_staff to authenticated;

-- Read-only for API roles; written by RPCs / the edge function.
grant select on public.confirmations, public.checkins, public.deal_events to authenticated;
grant select on public.checkin_events to authenticated;
grant select on public.extraction_jobs to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.cities          enable row level security;
alter table public.venues          enable row level security;
alter table public.featured_slots  enable row level security;
alter table public.profiles        enable row level security;
alter table public.venue_staff     enable row level security;
alter table public.deals           enable row level security;
alter table public.confirmations   enable row level security;
alter table public.checkins        enable row level security;
alter table public.checkin_events  enable row level security;
alter table public.deal_events     enable row level security;
alter table public.extraction_jobs enable row level security;

-- cities, venues, featured_slots: public read, admin write.
create policy "Cities are public" on public.cities
  for select to anon, authenticated using (true);
create policy "Admins manage cities" on public.cities
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Venues are public" on public.venues
  for select to anon, authenticated using (true);
create policy "Admins manage venues" on public.venues
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Featured slots are public" on public.featured_slots
  for select to anon, authenticated using (true);
create policy "Admins manage featured slots" on public.featured_slots
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- profiles: read/update own row; admins read all. Column grants keep role and 18+ out of reach.
create policy "Users read their own profile, admins read all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- venue_staff: staff see their own memberships; admins manage all.
create policy "Staff read their own memberships" on public.venue_staff
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Admins manage venue staff" on public.venue_staff
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- deals: anyone reads live deals; creators read their own; admins read and change all.
-- Inserts are forced to status 'draft' and created_by = caller by the deals_before_write trigger.
create policy "Live deals are public" on public.deals
  for select to anon, authenticated using (status = 'live');
create policy "Creators read their own deals" on public.deals
  for select to authenticated using (created_by = (select auth.uid()));
create policy "Admins read all deals" on public.deals
  for select to authenticated using ((select private.is_admin()));
create policy "Signed-in users submit drafts" on public.deals
  for insert to authenticated
  with check (status = 'draft' and created_by = (select auth.uid()));
create policy "Admins update deals" on public.deals
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins delete deals" on public.deals
  for delete to authenticated using ((select private.is_admin()));

-- confirmations, checkins, deal_events: users read their own rows only.
create policy "Users read their own confirmations" on public.confirmations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users read their own check-ins" on public.checkins
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users read their own deal events" on public.deal_events
  for select to authenticated using (user_id = (select auth.uid()));

-- checkin_events: that venue's staff and admins.
create policy "Venue staff and admins read check-in events" on public.checkin_events
  for select to authenticated
  using (private.is_staff_of(venue_id) or (select private.is_admin()));

-- extraction_jobs: users read their own; admins read all.
create policy "Users read their own extraction jobs, admins read all" on public.extraction_jobs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Storage: private 'posters' bucket. Signed-in users upload to {auth.uid()}/...;
-- nobody but the service role can read (no select policy).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Users upload posters into their own folder" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'posters'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- ---------------------------------------------------------------------------
-- Realtime: stream check-in events (RLS above decides who receives them).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'checkin_events'
     ) then
    alter publication supabase_realtime add table public.checkin_events;
  end if;
end;
$$;
