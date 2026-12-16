-- Build step 1, part 4: onboarding questionnaire -> Equipment & Setting Profile
-- (CLAUDE.md §4). One profile per clinician per organization, because the
-- same person can work with different equipment at different jobs.

create type public.practice_setting as enum (
  'high_school', 'college', 'pro', 'clinic', 'military',
  'performing_arts', 'industrial', 'private_practice', 'other'
);

create type public.equipment_category as enum ('facility', 'testing', 'treatment');

-- The checklist items. Stable codes let later steps (test-tier selection,
-- exercise selection, modality suggestions) refer to equipment reliably.
create table public.equipment_catalog (
  code       text primary key check (code ~ '^[a-z0-9_]+$'),
  category   public.equipment_category not null,
  label      text not null,
  sort_order integer not null default 0,
  active     boolean not null default true
);

create table public.setting_profiles (
  org_id               uuid not null references public.organizations (id) on delete cascade,
  user_id              uuid not null references auth.users (id) on delete cascade,
  practice_setting     public.practice_setting,
  practice_setting_other text check (char_length(practice_setting_other) <= 100),
  sports               text[] not null default '{}'
                       check (cardinality(sports) <= 60),
  typical_caseload     integer check (typical_caseload between 0 and 2000),
  minutes_per_athlete  integer check (minutes_per_athlete between 0 and 480),
  equipment            text[] not null default '{}',
  facility_other       text check (char_length(facility_other) <= 300),
  testing_other        text check (char_length(testing_other) <= 300),
  treatment_other      text check (char_length(treatment_other) <= 300),
  documentation_system text check (char_length(documentation_system) <= 100),
  export_formats       text[] not null default '{pdf}'
                       check (export_formats <@ array['pdf', 'plain_text', 'spreadsheet']),
  standing_orders_path text,
  -- Pages of the questionnaire the clinician skipped, so the app can remind
  -- them gently later.
  skipped_sections     text[] not null default '{}',
  completed_at         timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  primary key (org_id, user_id),
  constraint standing_orders_in_own_folder check (
    standing_orders_path is null
    or standing_orders_path like org_id::text || '/' || user_id::text || '/%'
  )
);

-- Every checked item must be a real, active catalog item.
create function app.check_equipment_codes() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_bad text;
begin
  select e into v_bad
  from unnest(new.equipment) e
  where not exists (select 1 from public.equipment_catalog c where c.code = e and c.active)
  limit 1;
  if v_bad is not null then
    raise exception 'Unknown equipment item: %', v_bad using errcode = '23503';
  end if;
  new.equipment := array(select distinct e from unnest(new.equipment) e order by e);
  return new;
end;
$$;

create trigger setting_profiles_check_equipment before insert or update on public.setting_profiles
  for each row execute function app.check_equipment_codes();
create trigger setting_profiles_touch before update on public.setting_profiles
  for each row execute function app.touch_updated_at();
create trigger setting_profiles_audit after insert or update or delete on public.setting_profiles
  for each row execute function app.audit_row_change();

alter table public.equipment_catalog enable row level security;
alter table public.setting_profiles enable row level security;
revoke all on public.equipment_catalog, public.setting_profiles from anon, authenticated;

grant select on public.equipment_catalog to authenticated;
create policy equipment_catalog_read on public.equipment_catalog
  for select to authenticated using (true);

grant select, insert, update on public.setting_profiles to authenticated;

-- Your own profile in the session's organization.
create policy setting_profiles_read_own on public.setting_profiles
  for select to authenticated
  using (org_id = app.current_org_id() and user_id = auth.uid() and app.org_access());
-- Org admins can see their clinicians' profiles.
create policy setting_profiles_read_admin on public.setting_profiles
  for select to authenticated
  using (org_id = app.current_org_id()
         and app.org_access_as(array['org_admin']::public.member_role[]));
create policy setting_profiles_insert_own on public.setting_profiles
  for insert to authenticated
  with check (org_id = app.current_org_id() and user_id = auth.uid()
              and app.org_access_as(array['org_admin', 'clinician', 'team_physician']::public.member_role[]));
create policy setting_profiles_update_own on public.setting_profiles
  for update to authenticated
  using (org_id = app.current_org_id() and user_id = auth.uid()
         and app.org_access_as(array['org_admin', 'clinician', 'team_physician']::public.member_role[]))
  with check (org_id = app.current_org_id() and user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Standing orders upload: private file storage, one folder per organization
-- and person: standing-orders/<org_id>/<user_id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('standing-orders', 'standing-orders', false, 20971520,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do nothing;

create policy standing_orders_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'standing-orders'
    and (storage.foldername(name))[1] = app.current_org_id()::text
    and app.org_access()
    and ((storage.foldername(name))[2] = auth.uid()::text
         or app.org_access_as(array['org_admin']::public.member_role[]))
  );
create policy standing_orders_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'standing-orders'
    and (storage.foldername(name))[1] = app.current_org_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
    and app.org_access_as(array['org_admin', 'clinician', 'team_physician']::public.member_role[])
  );
create policy standing_orders_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'standing-orders'
    and (storage.foldername(name))[1] = app.current_org_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
    and app.org_access()
  )
  with check (
    bucket_id = 'standing-orders'
    and (storage.foldername(name))[1] = app.current_org_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );
create policy standing_orders_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'standing-orders'
    and (storage.foldername(name))[1] = app.current_org_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
    and app.org_access()
  );
