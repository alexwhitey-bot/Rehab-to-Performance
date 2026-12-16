-- Groundwork Performance (code name rehabapp) — build step 1, part 1
-- Organizations, people, memberships, and the organization wall (CLAUDE.md §3).
--
-- How the wall works, in plain language:
--   * Every sign-in session carries exactly one organization, in the session
--     token's "org_id" claim. The claim is added by app.custom_access_token_hook
--     (see the auth migration) from app.session_orgs.
--   * Every organization-owned table has an org_id column, and its row-level
--     security policies only allow rows whose org_id equals the session's
--     organization AND where the person still has an active membership there.
--   * Clinicians, team physicians and org admins must also have passed two-step
--     sign-in (aal2) before any organization data is readable or writable.
--
-- Nothing in this file is clinical content.

create extension if not exists citext with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Private schema for helper functions and internal tables. It is never exposed
-- through the API (only "public" is).
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.org_kind as enum (
  'organization',   -- buys a set number of clinician seats
  'individual',     -- one clinician's own membership; a private organization of one
  'solo'            -- solo user programming their own training
);

create type public.member_role as enum (
  'org_admin',
  'clinician',
  'team_physician',
  'team_staff',
  'athlete',
  'guardian'
);

create type public.membership_status as enum ('active', 'ended');

create type public.credential as enum (
  'athletic_trainer',
  'physical_therapist',
  'sc_coach',
  'personal_trainer',
  'other'
);

-- ---------------------------------------------------------------------------
-- Reference data: states and age of adulthood (CLAUDE.md §5)
-- ---------------------------------------------------------------------------
create table public.us_states (
  code               char(2) primary key,
  name               text not null unique,
  age_of_majority    smallint not null check (age_of_majority between 18 and 21),
  source             text not null,
  -- Every state's value is confirmed by an attorney before launch (§19).
  attorney_confirmed boolean not null default false
);

-- ---------------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(btrim(name)) between 1 and 200),
  kind             public.org_kind not null,
  state_code       char(2) not null references public.us_states (code),
  clinician_seats  integer not null default 1 check (clinician_seats >= 1),
  physician_seats  integer not null default 0 check (physician_seats >= 0),
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- An individual clinician account or a solo user is an organization of one.
  constraint single_person_accounts_have_one_seat
    check (kind = 'organization' or (clinician_seats = 1 and physician_seats = 0))
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  full_name        text check (full_name is null or char_length(full_name) <= 200),
  credential       public.credential,
  credential_other text check (credential_other is null or char_length(credential_other) <= 100),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.memberships (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.member_role not null,
  status     public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  ended_at   timestamptz,
  ended_by   uuid references auth.users (id) on delete set null,
  unique (org_id, user_id, role),
  constraint ended_rows_have_end_time check ((status = 'ended') = (ended_at is not null))
);
create index memberships_user_idx on public.memberships (user_id) where status = 'active';

-- Which organization each sign-in session is working in. One row per session,
-- so a phone and a laptop can be in different organizations at the same time.
create table app.session_orgs (
  session_id uuid primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  set_at     timestamptz not null default now()
);
create index session_orgs_user_idx on app.session_orgs (user_id);

-- The organization a new session starts in (the last one the person used).
create table app.last_orgs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  org_id  uuid not null references public.organizations (id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  occurred_at  timestamptz not null default now(),
  actor_id     uuid,
  org_id       uuid references public.organizations (id) on delete set null,
  action       text not null,
  entity_table text,
  entity_id    text,
  details      jsonb not null default '{}'::jsonb
);
create index audit_log_org_time_idx on public.audit_log (org_id, occurred_at desc);

-- Nobody, not even the table owner role used by the API, may change or delete
-- an audit row.
create function app.audit_log_is_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'The audit log cannot be changed or deleted';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function app.audit_log_is_append_only();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function app.audit_log_is_append_only();

-- ---------------------------------------------------------------------------
-- Helper functions used by every policy
-- ---------------------------------------------------------------------------

-- The organization this session is working in, or null.
create function app.current_org_id() returns uuid
language sql stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'org_id', '')::uuid
$$;

-- Has this session passed two-step sign-in?
create function app.session_is_aal2() returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

-- Does the signed-in person hold one of these roles, actively, in this
-- session's organization? (null roles = any role)
create function app.has_role(roles public.member_role[] default null) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.user_id = auth.uid()
      and m.org_id = app.current_org_id()
      and m.status = 'active'
      and (roles is null or m.role = any (roles))
  )
$$;

-- The gate every organization-owned row goes through:
--   1. the session names an organization,
--   2. the person is an active member of it,
--   3. if they hold a staff role that requires two-step sign-in, it was passed.
create function app.org_access() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.current_org_id() is not null
     and app.has_role(null)
     and (
       app.session_is_aal2()
       or not app.has_role(array['org_admin', 'clinician', 'team_physician']::public.member_role[])
     )
$$;

-- Is this other person an active member of the session's organization?
create function app.is_active_member_of_current_org(p_user_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id
      and m.org_id = app.current_org_id()
      and m.status = 'active'
  )
$$;

-- Same gate, plus the person must hold one of the given roles.
create function app.org_access_as(roles public.member_role[]) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.org_access() and app.has_role(roles)
$$;

revoke all on function app.has_role(public.member_role[]) from public;
revoke all on function app.org_access() from public;
revoke all on function app.is_active_member_of_current_org(uuid) from public;
revoke all on function app.org_access_as(public.member_role[]) from public;
grant execute on function app.current_org_id(), app.session_is_aal2(),
  app.has_role(public.member_role[]), app.org_access(), app.is_active_member_of_current_org(uuid),
  app.org_access_as(public.member_role[]) to authenticated, service_role;

-- Write an audit row. Only callable from other database functions and triggers.
create function app.write_audit(
  p_action text, p_org_id uuid, p_entity_table text, p_entity_id text, p_details jsonb
) returns void
language sql security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, org_id, action, entity_table, entity_id, details)
  values (auth.uid(), p_org_id, p_action, p_entity_table, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;
revoke all on function app.write_audit(text, uuid, text, text, jsonb) from public;

-- Generic change-audit trigger: records who changed which row and which
-- columns. Column values are not copied, so the audit log never becomes a
-- second copy of health information.
create function app.audit_row_change() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row     jsonb;
  v_old     jsonb;
  v_changed text[];
  v_org     uuid;
  v_id      text;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    select array_agg(key order by key) into v_changed
    from jsonb_each(v_row) n
    where n.value is distinct from v_old -> n.key;
  end if;

  v_org := case
    when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
    else nullif(v_row ->> 'org_id', '')::uuid
  end;
  v_id := coalesce(v_row ->> 'id', v_row ->> 'user_id');

  perform app.write_audit(
    lower(tg_op), v_org, tg_table_name, v_id,
    case when v_changed is null then '{}'::jsonb
         else jsonb_build_object('changed_columns', to_jsonb(v_changed)) end
  );
  return null;
end;
$$;

create function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger organizations_touch before update on public.organizations
  for each row execute function app.touch_updated_at();
create trigger profiles_touch before update on public.profiles
  for each row execute function app.touch_updated_at();

create trigger organizations_audit after insert or update or delete on public.organizations
  for each row execute function app.audit_row_change();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function app.audit_row_change();

-- Every new sign-up gets a profile, with the name they typed at sign-up.
create function app.create_profile_for_new_user() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name)
  values (new.id, nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 200), ''))
  on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.create_profile_for_new_user();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.us_states     enable row level security;
alter table public.organizations enable row level security;
alter table public.profiles      enable row level security;
alter table public.memberships   enable row level security;
alter table public.audit_log     enable row level security;
alter table app.session_orgs     enable row level security;
alter table app.last_orgs        enable row level security;

-- Start from nothing, then grant only what each table needs.
revoke all on public.us_states, public.organizations, public.profiles,
  public.memberships, public.audit_log from anon, authenticated;
revoke all on app.session_orgs, app.last_orgs from public, anon, authenticated;

-- States: anyone signed in can read the list.
grant select on public.us_states to authenticated;
create policy us_states_read on public.us_states
  for select to authenticated using (true);

-- Organizations: only the session's organization. Admins can rename it or
-- change its state; seats change only through billing (service role).
-- New organizations are created through public.create_organization().
grant select on public.organizations to authenticated;
grant update (name, state_code) on public.organizations to authenticated;
create policy organizations_read on public.organizations
  for select to authenticated
  using (id = app.current_org_id() and app.org_access());
create policy organizations_admin_update on public.organizations
  for update to authenticated
  using (id = app.current_org_id() and app.org_access_as(array['org_admin']::public.member_role[]))
  with check (id = app.current_org_id());

-- Profiles: your own, plus people who are members of your session's
-- organization (e.g. the admin seeing clinicians' names).
grant select on public.profiles to authenticated;
grant update (full_name, credential, credential_other) on public.profiles to authenticated;
create policy profiles_read_own on public.profiles
  for select to authenticated using (user_id = auth.uid());
create policy profiles_read_org_members on public.profiles
  for select to authenticated
  using (app.org_access() and app.is_active_member_of_current_org(user_id));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Memberships: in the session's organization, your own rows; admins see all.
-- Changes go through functions (invite, accept, end) so seat limits and the
-- audit log can't be bypassed.
grant select on public.memberships to authenticated;
create policy memberships_read_own on public.memberships
  for select to authenticated
  using (org_id = app.current_org_id() and user_id = auth.uid() and app.org_access());
create policy memberships_read_admin on public.memberships
  for select to authenticated
  using (org_id = app.current_org_id()
         and app.org_access_as(array['org_admin']::public.member_role[]));

-- Audit log: org admins read their own organization's rows. No one writes
-- directly; rows come only from database functions and triggers.
grant select on public.audit_log to authenticated;
create policy audit_log_read_admin on public.audit_log
  for select to authenticated
  using (org_id = app.current_org_id()
         and app.org_access_as(array['org_admin']::public.member_role[]));

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- The organizations the signed-in person can switch to: id, name and kind
-- only, nothing from inside them.
create function public.my_organizations()
returns table (org_id uuid, name text, kind public.org_kind, roles public.member_role[], is_current boolean)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.kind,
         array_agg(m.role order by m.role),
         o.id = app.current_org_id()
  from public.memberships m
  join public.organizations o on o.id = m.org_id
  where m.user_id = auth.uid() and m.status = 'active'
  group by o.id, o.name, o.kind
  order by o.name
$$;

-- Choose the organization for this session. The app must refresh its session
-- right after, which issues a new token scoped to the new organization, and
-- clear anything it cached from the old one. Every switch is audited.
create function public.switch_organization(p_org_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_session uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_from    uuid := app.current_org_id();
begin
  if auth.uid() is null or v_session is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.memberships
    where user_id = auth.uid() and org_id = p_org_id and status = 'active'
  ) then
    raise exception 'You are not a member of that organization' using errcode = '42501';
  end if;

  insert into app.session_orgs (session_id, user_id, org_id)
  values (v_session, auth.uid(), p_org_id)
  on conflict (session_id) do update
    set org_id = excluded.org_id, set_at = now()
    where app.session_orgs.user_id = auth.uid();

  insert into app.last_orgs (user_id, org_id) values (auth.uid(), p_org_id)
  on conflict (user_id) do update set org_id = excluded.org_id;

  perform app.write_audit('switch_organization', p_org_id, 'organizations', p_org_id::text,
    jsonb_build_object('from_org_id', v_from, 'to_org_id', p_org_id,
                       'session_id', v_session));
end;
$$;

-- Create an organization, individual clinician account or solo account. The
-- creator becomes its org admin and a clinician. Requires two-step sign-in.
-- Every new organization starts with one clinician seat; more seats come only
-- through billing (build step 18), which runs with the service role.
create function public.create_organization(
  p_name text, p_kind public.org_kind, p_state_code char(2)
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not app.session_is_aal2() then
    raise exception 'Two-step sign-in is required to create an organization' using errcode = '42501';
  end if;

  insert into public.organizations (name, kind, state_code, created_by)
  values (btrim(p_name), p_kind, upper(p_state_code), auth.uid())
  returning id into v_org;

  insert into public.memberships (org_id, user_id, role)
  values (v_org, auth.uid(), 'org_admin'), (v_org, auth.uid(), 'clinician');

  perform public.switch_organization(v_org);
  return v_org;
end;
$$;

revoke all on function public.my_organizations() from public, anon;
revoke all on function public.switch_organization(uuid) from public, anon;
revoke all on function public.create_organization(text, public.org_kind, char) from public, anon;
grant execute on function public.my_organizations(), public.switch_organization(uuid),
  public.create_organization(text, public.org_kind, char) to authenticated;
