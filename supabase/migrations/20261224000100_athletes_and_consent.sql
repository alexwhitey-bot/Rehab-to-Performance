-- Build step 2: athletes, invitations and consent (CLAUDE.md §3, §5).
--
-- In plain language:
--   * A clinician adds an athlete. The athlete record belongs to the
--     organization, whether or not the athlete ever signs in.
--   * Athletes 13 and older get their own invitation link. If they are under
--     the age of adulthood for the organization's state, they name one parent
--     or guardian, and a clinician sends that person their own link.
--   * Athletes under 13 never get a login; the guardian is invited directly.
--   * An athlete's information opens to the athlete and guardian only once
--     the right person has signed consent. app.can_view_athlete() is the one
--     place that rule lives, and every later table about an athlete uses it.
--   * Every consent choice is its own signed, dated row that can never be
--     edited. Changing your mind adds a new row.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.invitation_audience as enum ('athlete', 'guardian');
create type public.guardian_relationship as enum ('parent', 'legal_guardian');

create type public.consent_audience as enum (
  'guardian',         -- signs for an athlete under the age of adulthood
  'athlete_minor',    -- the athlete's own agreement, alongside the guardian's consent
  'athlete_adult',    -- signs for themselves
  'takeover'          -- reached the age of adulthood; takes over from the guardian
);

create type public.consent_kind as enum (
  'app_use',          -- use of the app and data collection
  'messaging',
  'status_sharing',   -- activity status with coaches and team staff
  'outcomes_data',    -- separate, optional: anonymous outcomes data (§16)
  'athlete_agreement',
  'guardian_access'   -- an adult athlete lets their guardian keep the view
);

create type public.consent_decision as enum ('granted', 'declined', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.athletes (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete restrict,
  -- The athlete's own login, once they have one.
  user_id          uuid references auth.users (id) on delete restrict,
  legal_first_name text not null check (char_length(btrim(legal_first_name)) between 1 and 100),
  legal_last_name  text not null check (char_length(btrim(legal_last_name)) between 1 and 100),
  date_of_birth    date not null check (date_of_birth > date '1900-01-01'),
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, user_id),
  unique (id, org_id)
);
create unique index athletes_no_duplicates
  on public.athletes (org_id, lower(btrim(legal_first_name)), lower(btrim(legal_last_name)), date_of_birth);

create table public.athlete_invitations (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  athlete_id      uuid not null,
  audience        public.invitation_audience not null,
  contact_email   extensions.citext check (char_length(contact_email) between 3 and 320),
  contact_phone   text check (contact_phone ~ '^[0-9]{10,15}$'),
  -- The guardian's home address, to compare with what the guardian enters.
  guardian_street text check (char_length(guardian_street) <= 200),
  guardian_zip    text check (guardian_zip ~ '^[0-9]{5}$'),
  entered_by      uuid references auth.users (id) on delete set null,
  -- Only a hash of the code in the link is stored. Null until a clinician
  -- makes the link: a teen who names a guardian never sees that link.
  token_hash      bytea unique,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz,
  failed_attempts smallint not null default 0,
  locked_at       timestamptz,
  accepted_at     timestamptz,
  accepted_by     uuid references auth.users (id) on delete set null,
  revoked_at      timestamptz,
  foreign key (athlete_id, org_id) references public.athletes (id, org_id) on delete restrict,
  constraint has_a_contact check (contact_email is not null or contact_phone is not null),
  constraint guardian_has_address
    check (audience <> 'guardian' or (guardian_street is not null and guardian_zip is not null)),
  constraint athlete_has_email check (audience <> 'athlete' or contact_email is not null),
  constraint link_has_expiry check ((token_hash is null) = (expires_at is null))
);
create unique index athlete_invitations_one_pending
  on public.athlete_invitations (athlete_id, audience)
  where accepted_at is null and revoked_at is null;

create table public.guardianships (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  athlete_id   uuid not null,
  user_id      uuid not null references auth.users (id) on delete restrict,
  relationship public.guardian_relationship not null,
  -- When the guardian's answers matched the athlete's record.
  verified_at  timestamptz not null default now(),
  ended_at     timestamptz,
  ended_by     uuid references auth.users (id) on delete set null,
  foreign key (athlete_id, org_id) references public.athletes (id, org_id) on delete restrict
);
create unique index guardianships_one_active on public.guardianships (athlete_id) where ended_at is null;
create index guardianships_user_idx on public.guardianships (user_id) where ended_at is null;

-- The wording people sign, as versioned data. A signed record points at the
-- exact version, so published wording is never edited, only replaced.
create table public.consent_documents (
  id                uuid primary key default gen_random_uuid(),
  audience          public.consent_audience not null,
  version           integer not null check (version >= 1),
  language          text not null default 'en',
  title             text not null,
  sections          jsonb not null,  -- [{heading, body, bullets?}]
  items             jsonb not null,  -- [{kind, required, label, text}]
  closing           jsonb not null,  -- [{heading, body}]
  source            text not null,
  attorney_approved boolean not null default false,
  published_at      timestamptz not null default now(),
  unique (audience, version, language)
);

create table public.consent_records (
  id               bigint generated always as identity primary key,
  org_id           uuid not null,
  athlete_id       uuid not null,
  kind             public.consent_kind not null,
  decision         public.consent_decision not null,
  document_id      uuid not null references public.consent_documents (id) on delete restrict,
  signer_user_id   uuid not null references auth.users (id) on delete restrict,
  signer_capacity  public.invitation_audience not null,  -- signed as the athlete or as the guardian
  relationship     public.guardian_relationship,
  -- Typed signature. Null only when a choice is withdrawn with one tap.
  signature        text check (char_length(btrim(signature)) between 2 and 200),
  -- Names as they stood when signed, so the copy reads the same later.
  org_name         text not null,
  athlete_name     text not null,
  signed_at        timestamptz not null default now(),
  foreign key (athlete_id, org_id) references public.athletes (id, org_id) on delete restrict,
  constraint signed_unless_withdrawn check (decision = 'withdrawn' or signature is not null),
  constraint guardians_state_relationship check ((signer_capacity = 'guardian') = (relationship is not null))
);
create index consent_records_latest_idx on public.consent_records (athlete_id, kind, id desc);

create trigger athletes_touch before update on public.athletes
  for each row execute function app.touch_updated_at();
create trigger athletes_audit after insert or update or delete on public.athletes
  for each row execute function app.audit_row_change();
create trigger athlete_invitations_audit after insert or update or delete on public.athlete_invitations
  for each row execute function app.audit_row_change();
create trigger guardianships_audit after insert or update or delete on public.guardianships
  for each row execute function app.audit_row_change();
create trigger consent_records_audit after insert or update or delete on public.consent_records
  for each row execute function app.audit_row_change();

-- Signed consent and the wording behind it are never edited. Consent rows
-- are deleted only by the account-closing purge.
create function app.consent_is_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and tg_table_name = 'consent_records'
     and coalesce(current_setting('app.retention_purge', true), '') = 'on' then
    return old;
  end if;
  raise exception 'Signed consent cannot be changed or deleted' using errcode = '42501';
end;
$$;
create trigger consent_records_append_only before update or delete on public.consent_records
  for each row execute function app.consent_is_append_only();
create trigger consent_records_no_truncate before truncate on public.consent_records
  for each statement execute function app.consent_is_append_only();

create function app.consent_wording_is_fixed() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'attorney_approved') = (to_jsonb(old) - 'attorney_approved') then
    return new;
  end if;
  raise exception 'Published consent wording cannot be changed. Add a new version.' using errcode = '42501';
end;
$$;
create trigger consent_documents_fixed before update or delete on public.consent_documents
  for each row execute function app.consent_wording_is_fixed();

-- ---------------------------------------------------------------------------
-- Rules about age, matching and consent
-- ---------------------------------------------------------------------------
create function app.age_on(p_dob date, p_on date) returns integer
language sql immutable
set search_path = ''
as $$
  select extract(year from age(p_on, p_dob))::integer
$$;

-- Under the age of adulthood for the organization's state (§5)?
create function app.athlete_is_minor(p_athlete_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.age_on(a.date_of_birth, current_date) < s.age_of_majority
  from public.athletes a
  join public.organizations o on o.id = a.org_id
  join public.us_states s on s.code = o.state_code
  where a.id = p_athlete_id
$$;

-- For comparing typed names: ignores capitals, spaces, punctuation and accents.
create function app.match_key(p text) returns text
language sql immutable
set search_path = ''
as $$
  select coalesce(
    nullif(regexp_replace(lower(normalize(coalesce(p, ''), NFKD)), '[^[:alnum:]]', '', 'g'), ''),
    lower(btrim(coalesce(p, ''))))
$$;

-- For comparing street addresses: also treats "Street" and "St" as the same.
create function app.address_key(p text) returns text
language sql immutable
set search_path = ''
as $$
  select string_agg(
    case w
      when 'street' then 'st'   when 'avenue' then 'ave'  when 'av' then 'ave'
      when 'road' then 'rd'     when 'drive' then 'dr'    when 'lane' then 'ln'
      when 'court' then 'ct'    when 'boulevard' then 'blvd' when 'place' then 'pl'
      when 'circle' then 'cir'  when 'terrace' then 'ter' when 'parkway' then 'pkwy'
      when 'highway' then 'hwy' when 'trail' then 'trl'   when 'north' then 'n'
      when 'south' then 's'     when 'east' then 'e'      when 'west' then 'w'
      when 'apartment' then 'unit' when 'apt' then 'unit' when 'suite' then 'unit'
      when 'ste' then 'unit'
      else w end, '' order by n)
  from regexp_split_to_table(
    btrim(regexp_replace(replace(lower(coalesce(p, '')), '#', ' unit '), '[^[:alnum:]]+', ' ', 'g')), ' ')
    with ordinality as t(w, n)
$$;

-- Is this consent in force right now? The latest record for a choice decides,
-- and it counts only if the person who signed it still has the authority:
--   * a guardian's signature counts while they are the athlete's guardian;
--   * an athlete's own signature counts once they are an adult.
-- A guardian's consent stays in force past the birthday until the athlete
-- takes over, so care isn't interrupted.
create function app.consent_in_force(p_athlete_id uuid, p_kind public.consent_kind) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select r.decision = 'granted' and case
        when r.signer_capacity = 'guardian' then exists (
          select 1 from public.guardianships g
          where g.athlete_id = r.athlete_id and g.user_id = r.signer_user_id and g.ended_at is null)
        when p_kind = 'athlete_agreement' then true
        else not app.athlete_is_minor(r.athlete_id)
      end
    from public.consent_records r
    where r.athlete_id = p_athlete_id and r.kind = p_kind
    order by r.id desc
    limit 1
  ), false)
  -- Nothing else counts once consent to use the app is withdrawn.
  and (p_kind in ('app_use', 'athlete_agreement') or app.consent_in_force(p_athlete_id, 'app_use'))
$$;

-- Does a guardian still see the athlete? Always while the athlete is a minor.
-- Once the athlete is an adult, the guardian keeps full access until the
-- athlete decides, and then the athlete's latest choice counts (founder's
-- decision, Dec 24, 2026; the attorney is asked to confirm it before launch).
create function app.guardian_keeps_view(p_athlete_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.athlete_is_minor(p_athlete_id)
    or app.consent_in_force(p_athlete_id, 'guardian_access')
    or not exists (
      select 1 from public.consent_records r
      where r.athlete_id = p_athlete_id and r.kind = 'guardian_access')
$$;

-- May the signed-in person see this athlete's information? Clinical staff of
-- the organization, the athlete, or the guardian, each on their own terms.
create function app.can_view_athlete(p_athlete_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.org_access() and exists (
    select 1 from public.athletes a
    where a.id = p_athlete_id
      and a.org_id = app.current_org_id()
      and (
        app.has_role(array['clinician', 'team_physician']::public.member_role[])
        or (app.consent_in_force(a.id, 'app_use') and (
              (a.user_id = auth.uid()
                and app.has_role(array['athlete']::public.member_role[])
                and (not app.athlete_is_minor(a.id) or app.consent_in_force(a.id, 'athlete_agreement')))
              or (app.has_role(array['guardian']::public.member_role[])
                and exists (select 1 from public.guardianships g
                            where g.athlete_id = a.id and g.user_id = auth.uid() and g.ended_at is null)
                and app.guardian_keeps_view(a.id))
           ))
      )
  )
$$;

revoke all on function app.age_on(date, date), app.athlete_is_minor(uuid), app.match_key(text),
  app.address_key(text), app.consent_in_force(uuid, public.consent_kind), app.guardian_keeps_view(uuid),
  app.can_view_athlete(uuid) from public;
grant execute on function app.can_view_athlete(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.athletes            enable row level security;
alter table public.athlete_invitations enable row level security;
alter table public.guardianships       enable row level security;
alter table public.consent_documents   enable row level security;
alter table public.consent_records     enable row level security;
revoke all on public.athletes, public.athlete_invitations, public.guardianships,
  public.consent_documents, public.consent_records from anon, authenticated;

-- Reading only. Every change goes through the functions below.
grant select on public.athletes to authenticated;
create policy athletes_read on public.athletes
  for select to authenticated
  using (org_id = app.current_org_id() and app.can_view_athlete(id));

grant select (id, org_id, athlete_id, audience, contact_email, contact_phone, guardian_street, guardian_zip,
              entered_by, created_at, expires_at, failed_attempts, locked_at, accepted_at, accepted_by, revoked_at)
  on public.athlete_invitations to authenticated;
create policy athlete_invitations_read_clinicians on public.athlete_invitations
  for select to authenticated
  using (org_id = app.current_org_id() and app.org_access_as(array['clinician']::public.member_role[]));

grant select on public.guardianships to authenticated;
create policy guardianships_read on public.guardianships
  for select to authenticated
  using (org_id = app.current_org_id() and app.org_access()
         and (user_id = auth.uid() or app.can_view_athlete(athlete_id)));

grant select on public.consent_documents to authenticated;
create policy consent_documents_read on public.consent_documents
  for select to authenticated using (true);

-- People can always read what they signed themselves, even while locked.
grant select on public.consent_records to authenticated;
create policy consent_records_read on public.consent_records
  for select to authenticated
  using (org_id = app.current_org_id() and app.org_access()
         and (signer_user_id = auth.uid() or app.can_view_athlete(athlete_id)));

-- Step 1 let any member read the names of everyone in the organization. With
-- athletes and guardians joining, narrow it: staff see staff, clinical staff
-- also see athletes and guardians, and athletes and guardians see only
-- themselves.
create function app.can_see_member(p_user_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app.org_access_as(array['org_admin', 'clinician', 'team_physician']::public.member_role[])
    and exists (
      select 1 from public.memberships m
      where m.user_id = p_user_id and m.org_id = app.current_org_id() and m.status = 'active'
        and (m.role not in ('athlete', 'guardian')
             or app.has_role(array['clinician', 'team_physician']::public.member_role[]))
    )
$$;
revoke all on function app.can_see_member(uuid) from public;
grant execute on function app.can_see_member(uuid) to authenticated, service_role;

drop policy profiles_read_org_members on public.profiles;
create policy profiles_read_org_members on public.profiles
  for select to authenticated using (app.can_see_member(user_id));

drop policy memberships_read_admin on public.memberships;
create policy memberships_read_admin on public.memberships
  for select to authenticated
  using (org_id = app.current_org_id()
         and app.org_access_as(array['org_admin']::public.member_role[])
         and (role not in ('athlete', 'guardian')
              or app.has_role(array['clinician', 'team_physician']::public.member_role[])));

-- ---------------------------------------------------------------------------
-- Clinician: add athletes and manage their links
-- ---------------------------------------------------------------------------
create function app.require_clinician() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not app.org_access_as(array['clinician']::public.member_role[]) then
    raise exception 'Only a clinician can manage athletes' using errcode = '42501';
  end if;
  perform app.require_writable_org();
  if exists (select 1 from public.organizations where id = app.current_org_id() and kind = 'solo') then
    raise exception 'Solo accounts have no athlete list' using errcode = '42501';
  end if;
  return app.current_org_id();
end;
$$;
revoke all on function app.require_clinician() from public;

-- Make a fresh link for an invitation. The old link stops working.
create function app.issue_link(p_invitation_id uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update public.athlete_invitations
     set token_hash = extensions.digest(v_token, 'sha256'), expires_at = now() + interval '14 days',
         failed_attempts = 0, locked_at = null
   where id = p_invitation_id;
  return v_token;
end;
$$;
revoke all on function app.issue_link(uuid) from public;

create function app.clean_phone(p text) returns text
language sql immutable
set search_path = ''
as $$
  select nullif(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '')
$$;
revoke all on function app.clean_phone(text) from public;

-- Replace any waiting invitation for this person with a new one.
create function app.new_invitation(
  p_athlete public.athletes, p_audience public.invitation_audience,
  p_email text, p_phone text, p_street text, p_zip text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That email address doesn''t look right' using errcode = '22023', hint = 'bad_email';
  end if;
  update public.athlete_invitations set revoked_at = now()
   where athlete_id = p_athlete.id and audience = p_audience and accepted_at is null and revoked_at is null;
  insert into public.athlete_invitations
    (org_id, athlete_id, audience, contact_email, contact_phone, guardian_street, guardian_zip, entered_by)
  values (p_athlete.org_id, p_athlete.id, p_audience, v_email, app.clean_phone(p_phone),
          nullif(btrim(coalesce(p_street, '')), ''), left(nullif(btrim(coalesce(p_zip, '')), ''), 5), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function app.new_invitation(public.athletes, public.invitation_audience, text, text, text, text) from public;

-- Add an athlete. Under 13, the guardian is invited; otherwise the athlete is.
create function public.add_athlete(
  p_first_name text, p_last_name text, p_date_of_birth date,
  p_athlete_email text default null,
  p_guardian_email text default null, p_guardian_phone text default null,
  p_guardian_street text default null, p_guardian_zip text default null
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := app.require_clinician();
  v_a   public.athletes;
  v_inv uuid;
  v_child boolean := app.age_on(p_date_of_birth, current_date) < 13;
begin
  if p_date_of_birth is null or p_date_of_birth > current_date then
    raise exception 'Check the date of birth' using errcode = '22023';
  end if;
  begin
    insert into public.athletes (org_id, legal_first_name, legal_last_name, date_of_birth, created_by)
    values (v_org, btrim(p_first_name), btrim(p_last_name), p_date_of_birth, auth.uid())
    returning * into v_a;
  exception when unique_violation then
    raise exception 'This athlete is already on your list' using errcode = '23505', hint = 'duplicate';
  end;

  if v_child then
    v_inv := app.new_invitation(v_a, 'guardian', p_guardian_email, p_guardian_phone, p_guardian_street, p_guardian_zip);
  else
    v_inv := app.new_invitation(v_a, 'athlete', p_athlete_email, null, null, null);
  end if;
  return jsonb_build_object('athlete_id', v_a.id,
    'audience', case when v_child then 'guardian' else 'athlete' end,
    'token', app.issue_link(v_inv));
end;
$$;

create function app.athlete_for_change(p_athlete_id uuid) returns public.athletes
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := app.require_clinician();
  v_a   public.athletes;
begin
  select * into v_a from public.athletes where id = p_athlete_id and org_id = v_org for update;
  if v_a.id is null then
    raise exception 'Athlete not found' using errcode = 'P0002';
  end if;
  return v_a;
end;
$$;
revoke all on function app.athlete_for_change(uuid) from public;

-- Make (or remake) the link for a waiting invitation, e.g. once a teen has
-- named their guardian, or when a link expired or locked.
create function public.make_invitation_link(p_invitation_id uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := app.require_clinician();
begin
  perform 1 from public.athlete_invitations
  where id = p_invitation_id and org_id = v_org and accepted_at is null and revoked_at is null
  for update;
  if not found then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;
  return app.issue_link(p_invitation_id);
end;
$$;

-- Send the athlete's invitation to a different email, or give a login to an
-- athlete who has turned 13.
create function public.invite_athlete(p_athlete_id uuid, p_email text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a public.athletes := app.athlete_for_change(p_athlete_id);
begin
  if v_a.user_id is not null then
    raise exception 'This athlete already has a login' using errcode = 'P0001';
  end if;
  if app.age_on(v_a.date_of_birth, current_date) < 13 then
    raise exception 'Athletes under 13 use their guardian''s account' using errcode = '42501', hint = 'under_13';
  end if;
  return app.issue_link(app.new_invitation(v_a, 'athlete', p_email, null, null, null));
end;
$$;

-- Invite a guardian, or correct the contact a teen entered.
create function public.invite_guardian(
  p_athlete_id uuid, p_email text, p_phone text, p_street text, p_zip text
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a public.athletes := app.athlete_for_change(p_athlete_id);
begin
  if not app.athlete_is_minor(v_a.id) then
    raise exception 'This athlete is an adult and signs for themselves' using errcode = '42501';
  end if;
  if exists (select 1 from public.guardianships where athlete_id = v_a.id and ended_at is null) then
    raise exception 'This athlete already has a guardian' using errcode = 'P0001';
  end if;
  return app.issue_link(app.new_invitation(v_a, 'guardian', p_email, p_phone, p_street, p_zip));
end;
$$;

-- Fix a typo in the name or date of birth. Only until someone has confirmed
-- those details; after that they can't be changed here, because the date of
-- birth decides who may sign.
create function public.correct_athlete(
  p_athlete_id uuid, p_first_name text, p_last_name text, p_date_of_birth date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a public.athletes := app.athlete_for_change(p_athlete_id);
begin
  if v_a.user_id is not null or exists (select 1 from public.guardianships where athlete_id = v_a.id) then
    raise exception 'These details have already been confirmed' using errcode = '42501', hint = 'confirmed';
  end if;
  if p_date_of_birth is null or p_date_of_birth > current_date then
    raise exception 'Check the date of birth' using errcode = '22023';
  end if;
  if (app.age_on(p_date_of_birth, current_date) < 13) and exists (
    select 1 from public.athlete_invitations
    where athlete_id = v_a.id and audience = 'athlete' and accepted_at is null and revoked_at is null
  ) then
    -- Under 13 after all: the athlete's own link must stop working (COPPA).
    update public.athlete_invitations set revoked_at = now()
     where athlete_id = v_a.id and audience = 'athlete' and accepted_at is null and revoked_at is null;
  end if;
  update public.athletes
     set legal_first_name = btrim(p_first_name), legal_last_name = btrim(p_last_name), date_of_birth = p_date_of_birth
   where id = v_a.id;
end;
$$;

-- End a guardian's access (wrong person, or custody changed). The athlete's
-- account locks until a new guardian consents.
create function public.remove_guardian(p_athlete_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_a public.athletes := app.athlete_for_change(p_athlete_id);
  v_user uuid;
begin
  update public.guardianships set ended_at = now(), ended_by = auth.uid()
   where athlete_id = v_a.id and ended_at is null
  returning user_id into v_user;
  if v_user is null then
    raise exception 'This athlete has no guardian in the app' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.guardianships where org_id = v_a.org_id and user_id = v_user and ended_at is null) then
    update public.memberships set status = 'ended', ended_at = now(), ended_by = auth.uid()
     where org_id = v_a.org_id and user_id = v_user and role = 'guardian' and status = 'active';
  end if;
end;
$$;

-- When an admin ends a guardian's membership, their guardianships end too.
create function app.end_guardianships_with_membership() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.guardianships set ended_at = now(), ended_by = new.ended_by
   where org_id = new.org_id and user_id = new.user_id and ended_at is null;
  return null;
end;
$$;
create trigger memberships_end_guardianships after update on public.memberships
  for each row when (new.role = 'guardian' and new.status = 'ended' and old.status = 'active')
  execute function app.end_guardianships_with_membership();

-- The clinician's athlete list: who is ready, and who is waiting on what.
create function public.athlete_list()
returns table (
  athlete_id uuid, first_name text, last_name text, date_of_birth date,
  is_minor boolean, under_13 boolean, has_login boolean, status text,
  invitation_id uuid, invitation_audience public.invitation_audience,
  contact_email text, contact_phone text, guardian_name text,
  shares_status boolean, allows_messaging boolean
)
language sql stable security definer
set search_path = ''
as $$
  select a.id, a.legal_first_name, a.legal_last_name, a.date_of_birth,
    f.minor, app.age_on(a.date_of_birth, current_date) < 13, a.user_id is not null,
    case
      when f.open and (not f.minor or a.user_id is null or app.consent_in_force(a.id, 'athlete_agreement')) then 'ready'
      when i.locked_at is not null then 'details_check'
      when i.token_hash is not null and i.expires_at <= now() then 'link_expired'
      when i.audience = 'athlete' then 'waiting_athlete'
      when i.audience = 'guardian' and i.token_hash is null then 'guardian_link_needed'
      when i.audience = 'guardian' then 'waiting_guardian'
      when f.minor and g.id is null then 'guardian_missing'
      when f.latest = 'withdrawn' then 'consent_withdrawn'
      when f.minor and not f.open then 'waiting_guardian'
      when f.minor then 'waiting_agreement'
      when a.user_id is null then 'athlete_missing'
      else 'waiting_athlete'
    end,
    i.id, i.audience, i.contact_email::text, i.contact_phone, gp.full_name,
    app.consent_in_force(a.id, 'status_sharing'), app.consent_in_force(a.id, 'messaging')
  from public.athletes a
  cross join lateral (
    select app.athlete_is_minor(a.id) as minor, app.consent_in_force(a.id, 'app_use') as open,
      (select r.decision from public.consent_records r
       where r.athlete_id = a.id and r.kind = 'app_use' order by r.id desc limit 1) as latest
  ) f
  left join public.guardianships g on g.athlete_id = a.id and g.ended_at is null
  left join public.profiles gp on gp.user_id = g.user_id
  left join lateral (
    select * from public.athlete_invitations i
    where i.athlete_id = a.id and i.accepted_at is null and i.revoked_at is null
    order by i.audience limit 1   -- the athlete's own invitation comes first
  ) i on true
  where a.org_id = app.current_org_id()
    and app.org_access_as(array['clinician', 'team_physician']::public.member_role[])
  order by lower(a.legal_last_name), lower(a.legal_first_name)
$$;

-- ---------------------------------------------------------------------------
-- Athlete and guardian: open the link and confirm who they are
-- ---------------------------------------------------------------------------

-- Finds a link's invitation for the signed-in person, or says why it can't be
-- used. Reasons are returned, not raised, so failed tries stay counted.
create function app.invitation_problem(p_inv public.athlete_invitations) returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when p_inv.id is null or p_inv.revoked_at is not null or p_inv.accepted_at is not null
         or p_inv.expires_at <= now()
         or exists (select 1 from public.organizations where id = p_inv.org_id and archived_at is not null)
      then 'invalid'
    when p_inv.contact_email is not null
         and lower(p_inv.contact_email::text) <> lower(coalesce(auth.jwt() ->> 'email', '')) then 'wrong_email'
    when p_inv.locked_at is not null then 'locked'
  end
$$;
revoke all on function app.invitation_problem(public.athlete_invitations) from public;

create function app.count_failed_try(p_invitation_id uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.athlete_invitations;
begin
  update public.athlete_invitations
     set failed_attempts = failed_attempts + 1,
         locked_at = case when failed_attempts + 1 >= 5 then now() end
   where id = p_invitation_id
  returning * into v_inv;
  return jsonb_build_object('status', case when v_inv.locked_at is null then 'no_match' else 'locked' end);
end;
$$;
revoke all on function app.count_failed_try(uuid) from public;

-- What a link is for. Says nothing about the athlete.
create function public.open_invitation(p_token text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_inv public.athlete_invitations;
  v_problem text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select * into v_inv from public.athlete_invitations where token_hash = extensions.digest(p_token, 'sha256');
  v_problem := app.invitation_problem(v_inv);
  if v_problem is not null then
    return jsonb_build_object('status', v_problem);
  end if;
  return (select jsonb_build_object('status', 'ok', 'audience', v_inv.audience, 'org_name', o.name)
          from public.organizations o where o.id = v_inv.org_id);
end;
$$;

create function app.join_org(p_org_id uuid, p_role public.member_role) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.memberships (org_id, user_id, role) values (p_org_id, auth.uid(), p_role)
  on conflict (org_id, user_id, role) do update set status = 'active', ended_at = null, ended_by = null;
  perform public.switch_organization(p_org_id);
end;
$$;
revoke all on function app.join_org(uuid, public.member_role) from public;

-- The athlete confirms their legal name and date of birth. If they are under
-- the age of adulthood they must also name one parent or guardian, unless a
-- guardian is already linked. Returns a status:
--   joined | guardian_needed | no_match | locked | invalid | wrong_email |
--   guardian_is_athlete
create function public.accept_athlete_invitation(
  p_token text, p_first_name text, p_last_name text, p_date_of_birth date,
  p_guardian_email text default null, p_guardian_phone text default null,
  p_guardian_street text default null, p_guardian_zip text default null
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.athlete_invitations;
  v_a   public.athletes;
  v_problem text;
  v_needs_guardian boolean;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select * into v_inv from public.athlete_invitations
  where token_hash = extensions.digest(p_token, 'sha256') and audience = 'athlete' for update;
  v_problem := app.invitation_problem(v_inv);
  if v_problem is not null then
    return jsonb_build_object('status', v_problem);
  end if;

  select * into v_a from public.athletes where id = v_inv.athlete_id for update;
  if app.match_key(p_first_name) <> app.match_key(v_a.legal_first_name)
     or app.match_key(p_last_name) <> app.match_key(v_a.legal_last_name)
     or p_date_of_birth is distinct from v_a.date_of_birth then
    return app.count_failed_try(v_inv.id);
  end if;
  -- Under 13 never gets a login, whatever the link says (COPPA).
  if app.age_on(v_a.date_of_birth, current_date) < 13 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if exists (select 1 from public.guardianships where athlete_id = v_a.id and user_id = auth.uid() and ended_at is null)
     or exists (select 1 from public.athletes where org_id = v_a.org_id and user_id = auth.uid()) then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_needs_guardian := app.athlete_is_minor(v_a.id)
    and not exists (select 1 from public.guardianships where athlete_id = v_a.id and ended_at is null);
  if v_needs_guardian then
    if nullif(btrim(coalesce(p_guardian_email, '')), '') is null and app.clean_phone(p_guardian_phone) is null
       or nullif(btrim(coalesce(p_guardian_street, '')), '') is null
       or nullif(btrim(coalesce(p_guardian_zip, '')), '') is null then
      return jsonb_build_object('status', 'guardian_needed');
    end if;
    if lower(btrim(coalesce(p_guardian_email, ''))) = lower(v_inv.contact_email::text) then
      return jsonb_build_object('status', 'guardian_is_athlete');
    end if;
    -- No link is made here: a clinician makes and sends it.
    perform app.new_invitation(v_a, 'guardian', p_guardian_email, p_guardian_phone, p_guardian_street, p_guardian_zip);
  end if;

  update public.athletes set user_id = auth.uid() where id = v_a.id;
  update public.athlete_invitations set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
  perform app.join_org(v_a.org_id, 'athlete');
  return jsonb_build_object('status', 'joined');
end;
$$;

-- The guardian confirms the athlete's legal name and date of birth and their
-- own home address. All must match (§5). Same statuses as above.
create function public.accept_guardian_invitation(
  p_token text, p_relationship public.guardian_relationship,
  p_athlete_first_name text, p_athlete_last_name text, p_athlete_date_of_birth date,
  p_street text, p_zip text
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_inv public.athlete_invitations;
  v_a   public.athletes;
  v_problem text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select * into v_inv from public.athlete_invitations
  where token_hash = extensions.digest(p_token, 'sha256') and audience = 'guardian' for update;
  v_problem := app.invitation_problem(v_inv);
  if v_problem is not null then
    return jsonb_build_object('status', v_problem);
  end if;

  select * into v_a from public.athletes where id = v_inv.athlete_id for update;
  -- Athletes can't be their own guardian, whichever email they use.
  if v_a.user_id = auth.uid() then
    return jsonb_build_object('status', 'guardian_is_athlete');
  end if;
  if not app.athlete_is_minor(v_a.id) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if app.match_key(p_athlete_first_name) <> app.match_key(v_a.legal_first_name)
     or app.match_key(p_athlete_last_name) <> app.match_key(v_a.legal_last_name)
     or p_athlete_date_of_birth is distinct from v_a.date_of_birth
     or app.address_key(p_street) is distinct from app.address_key(v_inv.guardian_street)
     or left(btrim(coalesce(p_zip, '')), 5) <> v_inv.guardian_zip then
    return app.count_failed_try(v_inv.id);
  end if;

  insert into public.guardianships (org_id, athlete_id, user_id, relationship)
  values (v_a.org_id, v_a.id, auth.uid(), p_relationship);
  update public.athlete_invitations set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
  perform app.join_org(v_a.org_id, 'guardian');
  return jsonb_build_object('status', 'joined');
end;
$$;

-- ---------------------------------------------------------------------------
-- Athlete and guardian: consent
-- ---------------------------------------------------------------------------

-- Which wording should the signed-in person sign for this athlete, if any?
create function app.consent_audience_for_me(p_athlete_id uuid) returns public.consent_audience
language sql stable security definer
set search_path = ''
as $$
  select case
    when a.user_id = auth.uid() and app.has_role(array['athlete']::public.member_role[]) then
      case
        when app.athlete_is_minor(a.id) then 'athlete_minor'
        when exists (select 1 from public.guardianships g where g.athlete_id = a.id and g.ended_at is null)
          then 'takeover'
        else 'athlete_adult'
      end
    when app.athlete_is_minor(a.id) and app.has_role(array['guardian']::public.member_role[])
      and exists (select 1 from public.guardianships g
                  where g.athlete_id = a.id and g.user_id = auth.uid() and g.ended_at is null)
      then 'guardian'
  end::public.consent_audience
  from public.athletes a
  where a.id = p_athlete_id and a.org_id = app.current_org_id() and app.org_access()
$$;
revoke all on function app.consent_audience_for_me(uuid) from public;

-- Everyone the signed-in person looks after here (themselves, their children),
-- and the one next thing to do. Works while the account is locked, so it
-- returns only names and the next step.
create function public.my_athletes()
returns table (
  athlete_id uuid, capacity public.invitation_audience, first_name text, last_name text,
  org_name text, state_name text, age integer, guardian_name text,
  audience public.consent_audience, next_step text, is_open boolean
)
language sql stable security definer
set search_path = ''
as $$
  select a.id, c.capacity, a.legal_first_name, a.legal_last_name, o.name, s.name,
    app.age_on(a.date_of_birth, current_date), gp.full_name, w.audience,
    case
      when w.audience is null then case when v.open then 'none' else 'guardian_ended' end
      when w.audience = 'athlete_minor' then
        case when not app.consent_in_force(a.id, 'athlete_agreement') then 'sign'
             when not app.consent_in_force(a.id, 'app_use') then 'wait_for_guardian'
             else 'none' end
      when w.audience = 'takeover' then
        -- Done once the athlete has signed for themselves as an adult.
        case when app.consent_in_force(a.id, 'app_use') and exists (
               select 1 from public.consent_records r
               where r.athlete_id = a.id and r.kind = 'app_use' and r.signer_capacity = 'athlete')
             then 'none' else 'sign' end
      when app.consent_in_force(a.id, 'app_use') then 'none'
      else 'sign'
    end,
    v.open
  from public.athletes a
  join public.organizations o on o.id = a.org_id
  join public.us_states s on s.code = o.state_code
  left join public.guardianships g on g.athlete_id = a.id and g.ended_at is null
  left join public.profiles gp on gp.user_id = g.user_id
  cross join lateral (select case when a.user_id = auth.uid() then 'athlete' else 'guardian' end::public.invitation_audience as capacity) c
  cross join lateral (select app.consent_audience_for_me(a.id) as audience) w
  -- Open to them as the athlete or guardian. Someone who is also staff here
  -- uses the clinician screens for the rest.
  cross join lateral (
    select app.consent_in_force(a.id, 'app_use') and case
      when a.user_id = auth.uid() then not app.athlete_is_minor(a.id) or app.consent_in_force(a.id, 'athlete_agreement')
      else app.guardian_keeps_view(a.id) end as open
  ) v
  where a.org_id = app.current_org_id() and app.org_access()
    and ((a.user_id = auth.uid() and app.has_role(array['athlete']::public.member_role[]))
      or (g.user_id = auth.uid() and app.has_role(array['guardian']::public.member_role[])))
  order by c.capacity, a.date_of_birth
$$;

-- Sign. p_choices holds true or false for every item on the page, e.g.
-- {"app_use": true, "messaging": true, "status_sharing": false, ...}.
-- Each one becomes its own signed, dated record.
create function public.sign_consent(
  p_athlete_id uuid, p_document_id uuid, p_choices jsonb, p_signature text
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_audience public.consent_audience;
  v_doc  public.consent_documents;
  v_a    public.athletes;
  v_item jsonb;
  v_kind public.consent_kind;
  v_yes  boolean;
begin
  perform 1 from public.athletes where id = p_athlete_id and org_id = app.current_org_id() for update;
  v_audience := app.consent_audience_for_me(p_athlete_id);
  if v_audience is null then
    raise exception 'You can''t sign for this athlete' using errcode = '42501';
  end if;
  perform app.require_writable_org();
  if char_length(btrim(coalesce(p_signature, ''))) < 2 then
    raise exception 'Type your full name to sign' using errcode = '22023';
  end if;

  select * into v_doc from public.consent_documents where id = p_document_id;
  if v_doc.id is null or v_doc.audience <> v_audience or v_doc.version <> (
    select max(version) from public.consent_documents where audience = v_audience and language = v_doc.language
  ) then
    raise exception 'This wording has changed. Please read it again.' using errcode = '22023', hint = 'stale_document';
  end if;

  select * into v_a from public.athletes where id = p_athlete_id;
  for v_item in select * from jsonb_array_elements(v_doc.items) loop
    v_kind := (v_item ->> 'kind')::public.consent_kind;
    if jsonb_typeof(p_choices -> v_kind::text) is distinct from 'boolean' then
      raise exception 'Every choice needs an answer' using errcode = '22023';
    end if;
    v_yes := (p_choices ->> v_kind::text)::boolean;
    if (v_item ->> 'required')::boolean and not v_yes then
      raise exception 'The first choice is needed to use the app' using errcode = '22023', hint = 'required';
    end if;
    insert into public.consent_records
      (org_id, athlete_id, kind, decision, document_id, signer_user_id, signer_capacity, relationship,
       signature, org_name, athlete_name)
    select v_a.org_id, v_a.id, v_kind,
      case when v_yes then 'granted'
           when app.consent_in_force(v_a.id, v_kind) then 'withdrawn'
           else 'declined' end::public.consent_decision,
      v_doc.id, auth.uid(),
      case when v_audience = 'guardian' then 'guardian' else 'athlete' end::public.invitation_audience,
      case when v_audience = 'guardian' then (
        select relationship from public.guardianships
        where athlete_id = v_a.id and user_id = auth.uid() and ended_at is null) end,
      btrim(p_signature), o.name, btrim(v_a.legal_first_name) || ' ' || btrim(v_a.legal_last_name)
    from public.organizations o where o.id = v_a.org_id;
  end loop;
end;
$$;

-- Withdraw one choice, any time, in one tap. Allowed even while the
-- organization's account is closing.
create function public.withdraw_consent(p_athlete_id uuid, p_kind public.consent_kind) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_audience public.consent_audience;
  v_last public.consent_records;
begin
  perform 1 from public.athletes where id = p_athlete_id and org_id = app.current_org_id() for update;
  v_audience := app.consent_audience_for_me(p_athlete_id);
  -- You can turn off only the choices that are yours to give: a guardian can't
  -- withdraw the athlete's own agreement, nor a teen the guardian's consent.
  if v_audience is null or not exists (
    select 1 from public.consent_documents d, jsonb_array_elements(d.items) i
    where d.audience = v_audience and i ->> 'kind' = p_kind::text
  ) then
    raise exception 'You can''t change this choice' using errcode = '42501';
  end if;
  select * into v_last from public.consent_records
  where athlete_id = p_athlete_id and kind = p_kind order by id desc limit 1;
  if v_last.id is null or v_last.decision <> 'granted' then
    return;
  end if;
  insert into public.consent_records
    (org_id, athlete_id, kind, decision, document_id, signer_user_id, signer_capacity, relationship, org_name, athlete_name)
  values (v_last.org_id, p_athlete_id, p_kind, 'withdrawn', v_last.document_id, auth.uid(),
    case when v_audience = 'guardian' then 'guardian' else 'athlete' end::public.invitation_audience,
    case when v_audience = 'guardian' then (
      select relationship from public.guardianships
      where athlete_id = p_athlete_id and user_id = auth.uid() and ended_at is null) end,
    v_last.org_name, v_last.athlete_name);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'add_athlete(text, text, date, text, text, text, text, text)',
    'make_invitation_link(uuid)', 'invite_athlete(uuid, text)',
    'invite_guardian(uuid, text, text, text, text)', 'correct_athlete(uuid, text, text, date)',
    'remove_guardian(uuid)', 'athlete_list()', 'open_invitation(text)',
    'accept_athlete_invitation(text, text, text, date, text, text, text, text)',
    'accept_guardian_invitation(text, public.guardian_relationship, text, text, date, text, text)',
    'my_athletes()', 'sign_consent(uuid, uuid, jsonb, text)', 'withdraw_consent(uuid, public.consent_kind)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Account closing covers the new tables (§19). Same as before, plus the
-- athlete invitations, athletes, guardians and consent records.
-- ---------------------------------------------------------------------------
create or replace function app.close_organization(p_org_id uuid, p_by uuid) returns void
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
  update public.athlete_invitations
     set revoked_at = now()
   where org_id = p_org_id and accepted_at is null and revoked_at is null;
  perform app.write_audit('close_account', p_org_id, 'organizations', p_org_id::text, '{}'::jsonb);
end;
$$;

create or replace function app.purge_organization(p_org_id uuid) returns void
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
    'athletes', (select count(*) from public.athletes where org_id = p_org_id),
    'athlete_invitations', (select count(*) from public.athlete_invitations where org_id = p_org_id),
    'guardianships', (select count(*) from public.guardianships where org_id = p_org_id),
    'consent_records', (select count(*) from public.consent_records where org_id = p_org_id),
    'export_choice', v_o.export_choice
  );

  perform set_config('app.retention_purge', 'on', true);
  delete from public.consent_records where org_id = p_org_id;
  delete from public.guardianships where org_id = p_org_id;
  delete from public.athlete_invitations where org_id = p_org_id;
  delete from public.athletes where org_id = p_org_id;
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
