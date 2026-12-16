-- Build step 1, part 3: org admins invite clinicians and team physicians, up to
-- the organization's seats, and can end a person's access (CLAUDE.md §3).
-- Athlete, guardian and team staff invitations come in later build steps.

create table public.staff_invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  email       extensions.citext not null check (char_length(email) between 3 and 320),
  role        public.member_role not null
              check (role in ('org_admin', 'clinician', 'team_physician')),
  -- Only a hash of the invitation code is stored.
  token_hash  bytea not null unique,
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at  timestamptz
);
create unique index staff_invitations_one_pending
  on public.staff_invitations (org_id, email, role)
  where accepted_at is null and revoked_at is null;

create trigger staff_invitations_audit after insert or update or delete on public.staff_invitations
  for each row execute function app.audit_row_change();

alter table public.staff_invitations enable row level security;
revoke all on public.staff_invitations from anon, authenticated;
grant select (id, org_id, email, role, invited_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  on public.staff_invitations to authenticated;
create policy staff_invitations_read_admin on public.staff_invitations
  for select to authenticated
  using (org_id = app.current_org_id()
         and app.org_access_as(array['org_admin']::public.member_role[]));

-- Seats still free for a role in an organization: seats minus active members
-- in that role minus invitations still waiting. Admin-only people (e.g. an
-- athletic director who manages the account) don't use a seat.
create function app.free_seats(p_org_id uuid, p_role public.member_role, p_ignore_invitation uuid default null)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select case p_role
           when 'clinician' then o.clinician_seats
           when 'team_physician' then o.physician_seats
           else 2147483647
         end
       - (select count(*) from public.memberships m
          where m.org_id = p_org_id and m.role = p_role and m.status = 'active')::integer
       - (select count(*) from public.staff_invitations i
          where i.org_id = p_org_id and i.role = p_role
            and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
            and i.id is distinct from p_ignore_invitation)::integer
  from public.organizations o
  where o.id = p_org_id
$$;
revoke all on function app.free_seats(uuid, public.member_role, uuid) from public;

-- Org admin: invite someone by email. Returns the one-time invitation code,
-- which the app turns into a link. (Sending the email itself waits for an
-- email vendor with a signed BAA.)
create function public.invite_staff(p_email text, p_role public.member_role) returns text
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
  if p_role not in ('org_admin', 'clinician', 'team_physician') then
    raise exception 'This invitation is for clinicians, team physicians and admins only' using errcode = '22023';
  end if;

  -- Lock the organization row so two admins can't both take the last seat.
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

-- Org admin: withdraw an invitation that hasn't been accepted.
create function public.revoke_staff_invitation(p_invitation_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can withdraw invitations' using errcode = '42501';
  end if;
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

-- The invited person, signed in with two-step sign-in, accepts. The email on
-- their account must match the invitation.
create function public.accept_staff_invitation(p_token text) returns uuid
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

-- Org admin: end someone's role in the organization. Their access stops on
-- their next request; the records they created stay with the organization.
create function public.end_membership(p_membership_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_m public.memberships;
begin
  if not app.org_access_as(array['org_admin']::public.member_role[]) then
    raise exception 'Only an organization admin can remove staff' using errcode = '42501';
  end if;

  perform 1 from public.organizations where id = app.current_org_id() for update;
  select * into v_m from public.memberships
  where id = p_membership_id and org_id = app.current_org_id() and status = 'active'
  for update;
  if v_m.id is null then
    raise exception 'Membership not found' using errcode = 'P0002';
  end if;

  if v_m.role = 'org_admin' and (
    select count(*) from public.memberships
    where org_id = v_m.org_id and role = 'org_admin' and status = 'active'
  ) <= 1 then
    raise exception 'An organization needs at least one admin' using errcode = 'P0001';
  end if;

  update public.memberships
     set status = 'ended', ended_at = now(), ended_by = auth.uid()
   where id = v_m.id;

  -- If the person has no roles left here, sessions parked in this
  -- organization lose it at their next token refresh.
  if not exists (
    select 1 from public.memberships
    where org_id = v_m.org_id and user_id = v_m.user_id and status = 'active'
  ) then
    delete from app.session_orgs where org_id = v_m.org_id and user_id = v_m.user_id;
    delete from app.last_orgs where org_id = v_m.org_id and user_id = v_m.user_id;
  end if;
end;
$$;

revoke all on function public.invite_staff(text, public.member_role) from public, anon;
revoke all on function public.revoke_staff_invitation(uuid) from public, anon;
revoke all on function public.accept_staff_invitation(text) from public, anon;
revoke all on function public.end_membership(uuid) from public, anon;
grant execute on function public.invite_staff(text, public.member_role),
  public.revoke_staff_invitation(uuid), public.accept_staff_invitation(text),
  public.end_membership(uuid) to authenticated;
