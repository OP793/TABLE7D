-- Deals an admin adds skip the review queue: extract-deal calls this with the drafts it just
-- saved. If the person who added them is an admin, each one goes through approve_deal as that
-- admin, so it follows exactly the same rules as approving by hand (a day, a start time, a venue
-- or a pinned new venue). Drafts with compliance flags, or that approve_deal turns down, stay in
-- the queue for a proper look. For anyone else this does nothing.

create function public.approve_admin_drafts(p_user uuid, p_deal_ids uuid[])
returns uuid[]
language plpgsql set search_path = public as $$
declare
  v_id uuid;
  v_approved uuid[] := '{}';
begin
  if p_user is null or not exists (
    select 1 from public.profiles where id = p_user and role = 'admin'
  ) then
    return v_approved;
  end if;

  -- Act as that admin for the rest of this transaction, so approve_deal checks them and records
  -- them as the approver.
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);

  for v_id in
    select d.id from public.deals d
     where d.id = any (p_deal_ids)
       and d.created_by = p_user
       and d.status = 'draft'
       and cardinality(d.compliance_flags) = 0
     order by d.created_at, d.id
  loop
    begin
      perform public.approve_deal(v_id, false);
      v_approved := v_approved || v_id;
    exception when sqlstate 'PT409' then
      -- Missing a time, a day or a venue pin: it waits in the queue like any other draft.
      null;
    end;
  end loop;
  return v_approved;
end;
$$;

revoke execute on function public.approve_admin_drafts(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.approve_admin_drafts(uuid, uuid[]) to service_role;
