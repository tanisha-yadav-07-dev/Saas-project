-- This RPC is callable only with the server-side Supabase service role.
-- The Next.js server action first verifies the signed-in user and supplies that
-- immutable auth.users ID; browser roles receive no EXECUTE privilege.
create or replace function public.get_or_create_billing_workspace(p_user_id uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  workspace_id uuid;
  workspace_slug text;
begin
  if p_user_id is null or not exists (
    select 1 from auth.users where id = p_user_id
  ) then
    raise exception 'INVALID_USER';
  end if;

  -- Serialize concurrent Pay clicks for this account to prevent duplicate workspaces.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));

  select om.org_id into workspace_id
  from public.org_members om
  join public.organizations o on o.id = om.org_id
  where om.user_id = p_user_id
    and om.role = 'owner'
    and not o.is_archived
  order by o.created_at asc
  limit 1;

  if workspace_id is not null then
    return workspace_id;
  end if;

  if (select count(*) from public.org_members where user_id = p_user_id and role = 'owner') >= 3 then
    raise exception 'OWNER_WORKSPACE_LIMIT';
  end if;

  workspace_slug := 'billing-' || left(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 16);

  insert into public.organizations (name, slug, currency)
  values ('My Slotwise workspace', workspace_slug, 'USD')
  returning id into workspace_id;

  insert into public.org_members (org_id, user_id, role)
  values (workspace_id, p_user_id, 'owner');

  insert into public.subscriptions (org_id)
  values (workspace_id);

  return workspace_id;
end;
$$;

revoke all on function public.get_or_create_billing_workspace(uuid) from public, anon, authenticated;
grant execute on function public.get_or_create_billing_workspace(uuid) to service_role;
