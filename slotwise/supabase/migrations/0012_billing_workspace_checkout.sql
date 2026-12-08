-- Keep privileged billing bootstrap outside the exposed Data API schemas.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.get_or_create_billing_workspace() returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  workspace_id uuid;
  workspace_slug text;
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  -- Serialize concurrent Pay clicks for this account to prevent duplicate workspaces.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 0));

  select om.org_id into workspace_id
  from public.org_members om
  join public.organizations o on o.id = om.org_id
  where om.user_id = uid
    and om.role = 'owner'
    and not o.is_archived
  order by o.created_at asc
  limit 1;

  if workspace_id is not null then
    return workspace_id;
  end if;

  if (select count(*) from public.org_members where user_id = uid and role = 'owner') >= 3 then
    raise exception 'OWNER_WORKSPACE_LIMIT';
  end if;

  workspace_slug := 'billing-' || left(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 16);

  insert into public.organizations (name, slug, currency)
  values ('My Slotwise workspace', workspace_slug, 'USD')
  returning id into workspace_id;

  insert into public.org_members (org_id, user_id, role)
  values (workspace_id, uid, 'owner');

  insert into public.subscriptions (org_id)
  values (workspace_id);

  return workspace_id;
end;
$$;

revoke all on function private.get_or_create_billing_workspace() from public, anon;
grant execute on function private.get_or_create_billing_workspace() to authenticated;
