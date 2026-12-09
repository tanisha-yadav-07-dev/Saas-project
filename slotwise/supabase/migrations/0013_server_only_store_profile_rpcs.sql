-- Move privileged store-profile RPCs off the public authenticated API.
-- The Next.js server actions first validate the Supabase session and pass the
-- verified auth user ID. Only the server-only service role can execute these
-- narrowly scoped operations; no service-role key is exposed to the browser.
drop function public.create_organization_profile(text, text, text[], text, text);
drop function public.update_organization_profile(uuid, text, text, text[], text);

create function public.create_organization_profile(
  p_actor uuid,
  p_name text,
  p_description text,
  p_keywords text[],
  p_category text,
  p_currency text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_base text;
  v_org uuid;
begin
  if p_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80 then raise exception 'INVALID: store name must be 2-80 characters'; end if;
  if p_description is null or char_length(btrim(p_description)) not between 10 and 500 then raise exception 'INVALID: description must be 10-500 characters'; end if;
  if p_category is null or p_category not in ('doctor', 'coach', 'consultant') then raise exception 'INVALID: choose a valid store category'; end if;
  if p_currency is null or p_currency not in ('USD', 'EUR', 'GBP', 'INR') then raise exception 'INVALID: unsupported currency'; end if;
  if p_keywords is null or cardinality(p_keywords) not between 1 and 8
     or exists (select 1 from unnest(p_keywords) k where k is null or k !~ '^[a-z0-9][a-z0-9 -]{0,31}$') then
    raise exception 'INVALID: provide 1-8 valid keywords';
  end if;
  if (select count(*) from public.org_members where user_id = p_actor and role = 'owner') >= 3 then
    raise exception 'INVALID: you can own at most 3 stores';
  end if;

  v_base := trim(both '-' from left(regexp_replace(lower(btrim(p_name)), '[^a-z0-9]+', '-', 'g'), 30));
  if char_length(v_base) < 3 then v_base := 'store'; end if;
  v_slug := v_base;
  if exists (select 1 from public.organizations where slug = v_slug) then
    v_slug := left(v_base, 23) || '-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
  end if;

  insert into public.organizations (name, slug, description, keywords, category, currency)
  values (btrim(p_name), v_slug, btrim(p_description),
          (select array_agg(distinct lower(btrim(k))) from unnest(p_keywords) k),
          p_category, p_currency)
  returning id into v_org;
  insert into public.org_members (org_id, user_id, role) values (v_org, p_actor, 'owner');
  insert into public.subscriptions (org_id) values (v_org);
  return v_org;
end;
$$;

create function public.update_organization_profile(
  p_actor uuid,
  p_org uuid,
  p_name text,
  p_description text,
  p_keywords text[],
  p_category text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor is null then raise exception 'AUTH_REQUIRED'; end if;
  if not exists (
    select 1 from public.org_members
    where org_id = p_org and user_id = p_actor and role in ('owner', 'admin')
  ) then return false; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 80
     or p_description is null or char_length(btrim(p_description)) not between 10 and 500
     or p_category is null or p_category not in ('doctor', 'coach', 'consultant')
     or p_keywords is null or cardinality(p_keywords) not between 1 and 8
     or exists (select 1 from unnest(p_keywords) k where k is null or k !~ '^[a-z0-9][a-z0-9 -]{0,31}$') then
    raise exception 'INVALID: check the store profile fields';
  end if;

  update public.organizations
     set name = btrim(p_name),
         description = btrim(p_description),
         keywords = (select array_agg(distinct lower(btrim(k))) from unnest(p_keywords) k),
         category = p_category
   where id = p_org;
  return found;
end;
$$;

revoke execute on function public.create_organization_profile(uuid, text, text, text[], text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_organization_profile(uuid, text, text, text[], text, text) to service_role;
revoke execute on function public.update_organization_profile(uuid, uuid, text, text, text[], text) from public, anon, authenticated, service_role;
grant execute on function public.update_organization_profile(uuid, uuid, text, text, text[], text) to service_role;
