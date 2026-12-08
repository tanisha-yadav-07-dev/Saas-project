-- Make the auth-bound onboarding completion operation atomic and retry-safe.
-- This function never accepts a user ID and can modify only auth.uid()'s own row.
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

  insert into public.member_profiles (user_id, onboarded_at)
  values (v_user_id, now())
  on conflict (user_id)
  do update set onboarded_at = excluded.onboarded_at;
end;
$function$;

revoke all on function public.finish_member_onboarding() from public, anon, authenticated;
grant execute on function public.finish_member_onboarding() to authenticated;

commit;
