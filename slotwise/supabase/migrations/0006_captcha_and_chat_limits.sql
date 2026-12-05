-- CAPTCHA state is server-managed. Existing authenticated column-level UPDATE grants
-- do not include this column, so clients cannot mark themselves as verified.
alter table public.member_profiles
  add column if not exists captcha_verified_at timestamptz;

-- The base migration grants table-level INSERT to authenticated users. That would
-- let a user forge captcha_verified_at on their own profile row, bypassing the gate.
-- Re-grant INSERT only for ordinary profile fields; verification remains server-only.
revoke insert on public.member_profiles from public, anon, authenticated;
grant insert (user_id, persona, full_name, work_start, work_end, work_tz, resume_path, resume_name, onboarded_at)
  on public.member_profiles to authenticated;

-- Keep the existing shared global guard, and add a daily per-account ceiling.
-- The function is callable only by authenticated users and derives the user from auth.uid().
create or replace function public.consume_mimi_quota()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  perform pg_advisory_xact_lock(4815162342);

  if (select count(*) from public.mimi_usage
      where created_at > now() - interval '1 minute') >= 4 then
    return 'global_limit';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text, 4815162342));

  if (select count(*) from public.mimi_usage
      where user_id = uid and created_at > now() - interval '1 hour') >= 15 then
    return 'user_hour_limit';
  end if;

  if (select count(*) from public.mimi_usage
      where user_id = uid and created_at > now() - interval '1 day') >= 40 then
    return 'user_daily_limit';
  end if;

  insert into public.mimi_usage(user_id) values (uid);
  return 'allowed';
end;
$$;

revoke all on function public.consume_mimi_quota() from public, anon;
grant execute on function public.consume_mimi_quota() to authenticated;
