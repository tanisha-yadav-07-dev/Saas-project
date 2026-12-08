-- Keep member profile keys and onboarding state server-managed.
-- The authenticated user may edit only their own profile fields through RLS.
-- The completion RPC accepts no user ID and derives ownership from auth.uid().
begin;

create or replace function public.finish_member_onboarding()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED: sign in required';
  end if;

  update public.member_profiles
     set onboarded_at = now()
   where user_id = v_user_id;

  if not found then
    insert into public.member_profiles (user_id, onboarded_at)
    values (v_user_id, now());
  end if;
end;
$function$;

revoke all on function public.finish_member_onboarding() from public, anon, authenticated;
grant execute on function public.finish_member_onboarding() to authenticated;

commit;
