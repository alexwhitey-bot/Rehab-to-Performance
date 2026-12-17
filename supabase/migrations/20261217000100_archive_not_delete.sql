-- Record retention, part 1: archive instead of delete (CLAUDE.md §19).
--
-- In plain language:
--   * An organization (or individual clinician account) is never deleted
--     through the app. Closing it archives it: everything stays readable and
--     exportable, and nothing can be changed.
--   * The database refuses to delete an organization, or a person who still
--     has memberships, so records can never disappear along with an account.
--   * Only the retention process may permanently remove records, once each
--     athlete's state retention period has ended and no legal hold applies.
--     It arrives with the athlete record tables (build step 2 onward), and
--     signals itself by setting app.retention_purge = 'on' for its own
--     transaction.

alter table public.organizations
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Links block deletion instead of cascading it
-- ---------------------------------------------------------------------------
alter table public.memberships
  drop constraint memberships_org_id_fkey,
  add constraint memberships_org_id_fkey
    foreign key (org_id) references public.organizations (id) on delete restrict,
  drop constraint memberships_user_id_fkey,
  add constraint memberships_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete restrict;

alter table public.setting_profiles
  drop constraint setting_profiles_org_id_fkey,
  add constraint setting_profiles_org_id_fkey
    foreign key (org_id) references public.organizations (id) on delete restrict,
  drop constraint setting_profiles_user_id_fkey,
  add constraint setting_profiles_user_id_fkey
    foreign key (user_id) references auth.users (id) on delete restrict;

alter table public.staff_invitations
  drop constraint staff_invitations_org_id_fkey,
  add constraint staff_invitations_org_id_fkey
    foreign key (org_id) references public.organizations (id) on delete restrict;

-- The audit log keeps the id of an organization even after the retention
-- process removes it, so the record of who did what (and of the removal
-- itself) outlives the organization.
alter table public.audit_log drop constraint audit_log_org_id_fkey;

-- Belt and braces: even a direct database command can't delete an
-- organization, except the retention process.
create function app.block_organization_delete() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('app.retention_purge', true), '') <> 'on' then
    raise exception 'Organizations are archived, never deleted. Records are removed only by the retention process.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger organizations_no_delete before delete on public.organizations
  for each row execute function app.block_organization_delete();

-- ---------------------------------------------------------------------------
-- Archived organizations are read-only
-- ---------------------------------------------------------------------------
create function app.org_is_writable() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizations
    where id = app.current_org_id() and archived_at is null
  )
$$;
revoke all on function app.org_is_writable() from public;
grant execute on function app.org_is_writable() to authenticated, service_role;

-- "Restrictive" policies apply on top of every other policy on the table.
create policy organizations_not_archived on public.organizations
  as restrictive for update to authenticated
  using (archived_at is null);

create policy setting_profiles_not_archived_insert on public.setting_profiles
  as restrictive for insert to authenticated
  with check (app.org_is_writable());
create policy setting_profiles_not_archived_update on public.setting_profiles
  as restrictive for update to authenticated
  using (app.org_is_writable());

create policy standing_orders_not_archived_insert on storage.objects
  as restrictive for insert to authenticated
  with check (bucket_id <> 'standing-orders' or app.org_is_writable());
create policy standing_orders_not_archived_update on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> 'standing-orders' or app.org_is_writable());
create policy standing_orders_not_archived_delete on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id <> 'standing-orders' or app.org_is_writable());

-- Staff changes are refused in an archived organization.
create function app.require_writable_org() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not app.org_is_writable() then
    raise exception 'This organization is archived. Its records are read-only.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.require_writable_org() from public;
grant execute on function app.require_writable_org() to authenticated;

create or replace function public.invite_staff(p_email text, p_role public.member_role) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org   uuid := app.current_org_id();
  v_token text;
  v_kind  public.org_kind;
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can invite staff' using errcode = '42501';
  end if;
  perform app.require_writable_org();
  if p_role not in ('org_admin', 'clinician', 'team_physician') then
    raise exception 'This invitation is for clinicians, team physicians and admins only' using errcode = '22023';
  end if;

  select kind into v_kind from public.organizations where id = v_org for update;
  if v_kind <> 'organization' then
    raise exception 'Individual and solo accounts can''t add staff' using errcode = '42501';
  end if;
  if app.free_seats(v_org, p_role) < 1 then
    raise exception 'No free seats for this role' using errcode = 'P0001', hint = 'seats_full';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.staff_invitations (org_id, email, role, token_hash, invited_by)
  values (v_org, lower(btrim(p_email)), p_role,
          extensions.digest(v_token, 'sha256'), auth.uid());
  return v_token;
end;
$$;

create or replace function public.accept_staff_invitation(p_token text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.staff_invitations;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not app.session_is_aal2() then
    raise exception 'Two-step sign-in is required before joining an organization' using errcode = '42501';
  end if;

  select * into v_inv from public.staff_invitations
  where token_hash = extensions.digest(p_token, 'sha256')
  for update;

  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.accepted_at is not null
     or v_inv.expires_at <= now() then
    raise exception 'This invitation is no longer valid' using errcode = 'P0002';
  end if;
  if lower(v_inv.email::text) <> lower(coalesce(auth.jwt() ->> 'email', '')) then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;
  if exists (select 1 from public.organizations where id = v_inv.org_id and archived_at is not null) then
    raise exception 'This invitation is no longer valid' using errcode = 'P0002';
  end if;

  perform 1 from public.organizations where id = v_inv.org_id for update;
  if app.free_seats(v_inv.org_id, v_inv.role, v_inv.id) < 1 then
    raise exception 'No free seats for this role' using errcode = 'P0001', hint = 'seats_full';
  end if;

  insert into public.memberships (org_id, user_id, role)
  values (v_inv.org_id, auth.uid(), v_inv.role)
  on conflict (org_id, user_id, role) do update
    set status = 'active', ended_at = null, ended_by = null;

  update public.staff_invitations
     set accepted_at = now(), accepted_by = auth.uid()
   where id = v_inv.id;

  perform public.switch_organization(v_inv.org_id);
  return v_inv.org_id;
end;
$$;

create or replace function public.revoke_staff_invitation(p_invitation_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can withdraw invitations' using errcode = '42501';
  end if;
  perform app.require_writable_org();
  update public.staff_invitations
     set revoked_at = now()
   where id = p_invitation_id
     and org_id = app.current_org_id()
     and accepted_at is null and revoked_at is null;
  if not found then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Ending someone's access stays possible in an archived organization, so an
-- admin can still close out staff who shouldn't read the archive.

-- ---------------------------------------------------------------------------
-- Closing an account: archive the organization
-- ---------------------------------------------------------------------------
create function public.archive_organization() returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := app.current_org_id();
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can close the account' using errcode = '42501';
  end if;
  update public.organizations
     set archived_at = now(), archived_by = auth.uid()
   where id = v_org and archived_at is null;
  if not found then
    raise exception 'This organization is already archived' using errcode = 'P0001';
  end if;
  -- Pending invitations can no longer be used.
  update public.staff_invitations
     set revoked_at = now()
   where org_id = v_org and accepted_at is null and revoked_at is null;
end;
$$;

revoke all on function public.archive_organization() from public, anon;
grant execute on function public.archive_organization() to authenticated;

-- my_organizations() also says whether each organization is archived.
drop function public.my_organizations();
create function public.my_organizations()
returns table (org_id uuid, name text, kind public.org_kind, roles public.member_role[],
               is_current boolean, archived boolean)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.kind,
         array_agg(m.role order by m.role),
         o.id = app.current_org_id(),
         o.archived_at is not null
  from public.memberships m
  join public.organizations o on o.id = m.org_id
  where m.user_id = auth.uid() and m.status = 'active'
  group by o.id, o.name, o.kind, o.archived_at
  order by o.name
$$;
revoke all on function public.my_organizations() from public, anon;
grant execute on function public.my_organizations() to authenticated;
