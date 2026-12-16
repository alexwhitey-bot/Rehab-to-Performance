-- Build step 1, part 2: put the session's organization into the sign-in token.
--
-- Supabase Auth calls this function every time it issues or refreshes a
-- session token (configured in supabase/config.jsonc, auth.hook.custom_access_token).
-- It adds an "org_id" claim naming the one organization the session works in.
-- If the person is no longer an active member of that organization, the claim
-- is left out, so the session can see no organization data at all.

create function app.custom_access_token_hook(event jsonb) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_claims  jsonb := coalesce(event -> 'claims', '{}'::jsonb);
  v_user    uuid  := nullif(event ->> 'user_id', '')::uuid;
  v_session uuid  := nullif(v_claims ->> 'session_id', '')::uuid;
  v_org     uuid;
begin
  if v_user is null then
    return event;
  end if;

  -- 1. The organization this session already chose.
  if v_session is not null then
    select s.org_id into v_org
    from app.session_orgs s
    where s.session_id = v_session and s.user_id = v_user;
  end if;

  -- 2. A new session starts in the organization the person used last,
  --    or in their only organization.
  if v_org is null then
    select l.org_id into v_org from app.last_orgs l where l.user_id = v_user;
    if v_org is null then
      select min(m.org_id::text)::uuid into v_org
      from public.memberships m
      where m.user_id = v_user and m.status = 'active'
      having count(distinct m.org_id) = 1;
    end if;
    if v_org is not null and v_session is not null then
      insert into app.session_orgs (session_id, user_id, org_id)
      values (v_session, v_user, v_org)
      on conflict (session_id) do nothing;
    end if;
  end if;

  -- 3. Only keep it if the membership is still active.
  if v_org is not null and not exists (
    select 1 from public.memberships m
    where m.user_id = v_user and m.org_id = v_org and m.status = 'active'
  ) then
    v_org := null;
  end if;

  if v_org is null then
    v_claims := v_claims - 'org_id';
  else
    v_claims := jsonb_set(v_claims, '{org_id}', to_jsonb(v_org::text));
  end if;

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

grant usage on schema app to supabase_auth_admin;
grant execute on function app.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function app.custom_access_token_hook(jsonb) from public, anon, authenticated;
