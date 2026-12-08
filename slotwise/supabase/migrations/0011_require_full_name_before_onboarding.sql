-- Enforce the required full name inside the privileged RPC as well as the server action.
-- A direct authenticated RPC call must not be able to bypass the onboarding requirement.
begin;

create or replace function public.finish_member_onboarding()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_full_name text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'AUTH_REQUIRED: sign in required';
  end if;

  select btrim(full_name)
    into v_full_name
    from public.member_profiles
   where user_id = v_user_id
   for update;

  if v_full_name is null or char_length(v_full_name) < 2 then
    raise exception using errcode = '23514', message = 'FULL_NAME_REQUIRED: enter your full name before completing onboarding';
  end if;

  update public.member_profiles
     set onboarded_at = now()
   where user_id = v_user_id;

  if not found then
    raise exception using errcode = '42501', message = 'PROFILE_REQUIRED: complete your profile first';
  end if;
end;
$function$;

revoke all on function public.finish_member_onboarding() from public, anon, authenticated;
grant execute on function public.finish_member_onboarding() to authenticated;

commit;
