-- Closing an account (CLAUDE.md §19).
--
-- In plain language:
--   * Nothing is ever deleted along with an account by accident: an
--     organization can't be deleted directly, and links between tables block
--     deletion instead of cascading it.
--   * Closing an account makes it read-only and asks the admin to export
--     every record. Then, as the business associate agreement requires, all
--     of that organization's data is deleted:
--       - export chosen: once the export is downloaded, or 7 days after it
--         was prepared;
--       - export declined: as soon as the admin confirms the second prompt;
--       - account lapsed with no answer: 30 days after it closed.
--   * The deletion itself (app.purge_organization) runs from a scheduled
--     server job with the service role. Uploaded files must be removed
--     through the Storage API first; the purge refuses while any remain.

create type public.export_choice as enum ('export', 'decline');

alter table public.organizations
  -- When the account was closed or deactivated. From then on it is read-only.
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users (id) on delete set null,
  -- The admin's answer to the export prompt, and when everything is deleted.
  add column export_choice public.export_choice,
  add column export_answered_by uuid references auth.users (id) on delete set null,
  add column export_ready_at timestamptz,
  add column export_downloaded_at timestamptz,
  add column delete_after timestamptz,
  add constraint closing_accounts_have_a_deletion_date
    check ((archived_at is null) = (delete_after is null));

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

-- The audit log keeps the id of an organization after it is deleted, so the
-- record of who did what (and of the deletion itself) outlives it. Audit rows
-- never hold health details: only who, what action, which row, and which
-- columns changed.
alter table public.audit_log drop constraint audit_log_org_id_fkey;

-- Belt and braces: even a direct database command can't delete an
-- organization, except the purge step below.
create function app.block_organization_delete() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('app.retention_purge', true), '') <> 'on' then
    raise exception 'Organizations are closed through the account-closing process, never deleted directly.'
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger organizations_no_delete before delete on public.organizations
  for each row execute function app.block_organization_delete();

-- ---------------------------------------------------------------------------
-- Closed (archived) organizations are read-only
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
    raise exception 'This account is closed. Its records are read-only until they are deleted.' using errcode = '42501';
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
-- Closing an account
-- ---------------------------------------------------------------------------

-- Shared by closing (admin) and lapsing (billing): read-only from now on,
-- pending invitations stop working, and deletion is due in 30 days unless
-- the admin answers the export prompt sooner.
create function app.close_organization(p_org_id uuid, p_by uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.organizations
     set archived_at = now(), archived_by = p_by, delete_after = now() + interval '30 days'
   where id = p_org_id and archived_at is null;
  if not found then
    raise exception 'This account is already closed' using errcode = 'P0001';
  end if;
  update public.staff_invitations
     set revoked_at = now()
   where org_id = p_org_id and accepted_at is null and revoked_at is null;
  perform app.write_audit('close_account', p_org_id, 'organizations', p_org_id::text, '{}'::jsonb);
end;
$$;
revoke all on function app.close_organization(uuid, uuid) from public;

-- Admin closes the account (step 1 of the closing screens).
create function public.close_account() returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can close the account' using errcode = '42501';
  end if;
  perform app.close_organization(app.current_org_id(), auth.uid());
end;
$$;

-- Billing (service role) when a subscription lapses (build step 18).
create function app.lapse_account(p_org_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  select app.close_organization(p_org_id, null)
$$;
revoke all on function app.lapse_account(uuid) from public;
grant execute on function app.lapse_account(uuid) to service_role;

-- The text of the second prompt. The app shows it word for word, and the
-- admin must send back the exact acknowledgement and the word DELETE.
create function public.decline_export_notice() returns text
language sql immutable
as $$
  select 'I have read and understand this notice'
$$;

-- Admin answers the export prompt.
--   'export':  the export is prepared; deletion follows its download, or 7 days.
--   'decline': only with the acknowledgement and DELETE typed; deletion is due now.
create function public.answer_export_prompt(
  p_choice public.export_choice, p_acknowledgement text default null, p_confirm text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := app.current_org_id();
  v_o   public.organizations;
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can answer this' using errcode = '42501';
  end if;
  select * into v_o from public.organizations where id = v_org for update;
  if v_o.archived_at is null then
    raise exception 'Close the account first' using errcode = 'P0001';
  end if;
  if v_o.export_choice is not null then
    raise exception 'This has already been answered' using errcode = 'P0001';
  end if;

  if p_choice = 'decline' then
    if p_acknowledgement is distinct from public.decline_export_notice() or p_confirm is distinct from 'DELETE' then
      raise exception 'Confirm the notice and type DELETE to continue' using errcode = '22023';
    end if;
    update public.organizations
       set export_choice = 'decline', export_answered_by = auth.uid(), delete_after = now()
     where id = v_org;
  else
    -- The export file itself is built by a server job (with the PDF and
    -- spreadsheet exports from later build steps), which then calls
    -- app.mark_export_ready().
    update public.organizations
       set export_choice = 'export', export_answered_by = auth.uid()
     where id = v_org;
  end if;
  perform app.write_audit('answer_export_prompt', v_org, 'organizations', v_org::text,
    jsonb_build_object('choice', p_choice));
end;
$$;

-- Export job (service role): the file is ready; deletion in 7 days unless
-- it's downloaded sooner.
create function app.mark_export_ready(p_org_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.organizations
     set export_ready_at = now(), delete_after = now() + interval '7 days'
   where id = p_org_id and export_choice = 'export' and export_ready_at is null
$$;
revoke all on function app.mark_export_ready(uuid) from public;
grant execute on function app.mark_export_ready(uuid) to service_role;

-- Download finished: deletion is due now.
create function app.mark_export_downloaded(p_org_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.organizations
     set export_downloaded_at = now(), delete_after = now()
   where id = p_org_id and export_ready_at is not null and export_downloaded_at is null;
  perform app.write_audit('export_downloaded', p_org_id, 'organizations', p_org_id::text, '{}'::jsonb);
end;
$$;
revoke all on function app.mark_export_downloaded(uuid) from public;
grant execute on function app.mark_export_downloaded(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Deletion (service role, from the scheduled job)
-- ---------------------------------------------------------------------------
create function app.purge_organization(p_org_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_o public.organizations;
  v_counts jsonb;
begin
  select * into v_o from public.organizations where id = p_org_id for update;
  if v_o.id is null then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  if v_o.delete_after is null or v_o.delete_after > now() then
    raise exception 'This organization is not due for deletion' using errcode = '42501';
  end if;
  -- An export that was asked for but isn't ready yet must never be cut off.
  if v_o.export_choice = 'export' and v_o.export_ready_at is null then
    raise exception 'The export for this organization is not ready yet' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects where (storage.foldername(name))[1] = p_org_id::text) then
    raise exception 'Delete this organization''s files through the Storage API first' using errcode = 'P0001';
  end if;

  v_counts := jsonb_build_object(
    'setting_profiles', (select count(*) from public.setting_profiles where org_id = p_org_id),
    'memberships', (select count(*) from public.memberships where org_id = p_org_id),
    'staff_invitations', (select count(*) from public.staff_invitations where org_id = p_org_id),
    'export_choice', v_o.export_choice
  );

  perform set_config('app.retention_purge', 'on', true);
  delete from public.setting_profiles where org_id = p_org_id;
  delete from public.staff_invitations where org_id = p_org_id;
  delete from app.session_orgs where org_id = p_org_id;
  delete from app.last_orgs where org_id = p_org_id;
  delete from public.memberships where org_id = p_org_id;
  delete from public.organizations where id = p_org_id;
  perform set_config('app.retention_purge', 'off', true);

  perform app.write_audit('delete_account_data', p_org_id, 'organizations', p_org_id::text, v_counts);
end;
$$;
revoke all on function app.purge_organization(uuid) from public;
grant execute on function app.purge_organization(uuid) to service_role;

-- Organizations whose deletion is due, for the scheduled job.
create function app.organizations_due_for_deletion() returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select id from public.organizations
  where delete_after <= now()
    and not (export_choice = 'export' and export_ready_at is null)
$$;
revoke all on function app.organizations_due_for_deletion() from public;
grant execute on function app.organizations_due_for_deletion() to service_role;

revoke all on function public.close_account() from public, anon;
revoke all on function public.answer_export_prompt(public.export_choice, text, text) from public, anon;
revoke all on function public.decline_export_notice() from public, anon;
grant execute on function public.close_account(), public.answer_export_prompt(public.export_choice, text, text),
  public.decline_export_notice() to authenticated;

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
