-- Authentication failure tracking. Only the server-side service role may access this table.
create table if not exists public.auth_login_attempts (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  failure_count integer not null default 0 check (failure_count between 0 and 3),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.auth_login_attempts enable row level security;
revoke all on public.auth_login_attempts from public, anon, authenticated;
grant all on public.auth_login_attempts to service_role;

create or replace function public.auth_login_status(p_email_hash text)
returns table(locked boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lock timestamptz;
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}
    return query select true, 900;
    return;
  end if;
  select a.locked_until into v_lock
  from public.auth_login_attempts a
  where a.email_hash = p_email_hash;

  return query select
    coalesce(v_lock > now(), false),
    greatest(0, ceil(extract(epoch from (coalesce(v_lock, now()) - now())))::integer);
end;
$$;

create or replace function public.auth_login_failure(p_email_hash text)
returns table(locked boolean, retry_after_seconds integer, failures integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.auth_login_attempts%rowtype;
  v_now timestamptz := now();
begin
  if p_email_hash !~ '^[0-9a-f]{64}$' then
    return query select true, 900, 3;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
  select * into v_row from public.auth_login_attempts where email_hash = p_email_hash for update;

  if not found then
    insert into public.auth_login_attempts(email_hash, failure_count, window_started_at, updated_at)
    values (p_email_hash, 1, v_now, v_now)
    returning * into v_row;
  elsif v_row.locked_until is not null and v_row.locked_until > v_now then
    return query select true, greatest(1, ceil(extract(epoch from (v_row.locked_until - v_now)))::integer), v_row.failure_count;
    return;
  elsif v_row.window_started_at <= v_now - interval '15 minutes' then
    update public.auth_login_attempts
      set failure_count = 1, window_started_at = v_now, locked_until = null, updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
  else
    update public.auth_login_attempts
      set failure_count = least(failure_count + 1, 3),
          locked_until = case when failure_count + 1 >= 3 then v_now + interval '15 minutes' else null end,
          updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
  end if;

  return query select
    coalesce(v_row.locked_until > v_now, false),
    case when v_row.locked_until > v_now then greatest(1, ceil(extract(epoch from (v_row.locked_until - v_now)))::integer) else 0 end,
    v_row.failure_count;
end;
$$;

create or replace function public.auth_login_clear(p_email_hash text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_email_hash ~ '^[0-9a-f]{64}$' then
    delete from public.auth_login_attempts where email_hash = p_email_hash;
  end if;
end;
$$;

revoke all on function public.auth_login_status(text) from public, anon, authenticated;
revoke all on function public.auth_login_failure(text) from public, anon, authenticated;
revoke all on function public.auth_login_clear(text) from public, anon, authenticated;
grant execute on function public.auth_login_status(text) to service_role;
grant execute on function public.auth_login_failure(text) to service_role;
grant execute on function public.auth_login_clear(text) to service_role;
 then
    return query select true, 900;
    return;
  end if;
  select a.locked_until into v_lock
  from public.auth_login_attempts a
  where a.email_hash = p_email_hash;

  return query select
    coalesce(v_lock > now(), false),
    greatest(0, ceil(extract(epoch from (coalesce(v_lock, now()) - now())))::integer);
end;
$$;

create or replace function public.auth_login_failure(p_email_hash text)
returns table(locked boolean, retry_after_seconds integer, failures integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.auth_login_attempts%rowtype;
  v_now timestamptz := now();
begin
  if p_email_hash !~ '^[0-9a-f]{64}$' then
    return query select true, 900, 3;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
  select * into v_row from public.auth_login_attempts where email_hash = p_email_hash for update;

  if not found then
    insert into public.auth_login_attempts(email_hash, failure_count, window_started_at, updated_at)
    values (p_email_hash, 1, v_now, v_now)
    returning * into v_row;
  elsif v_row.locked_until is not null and v_row.locked_until > v_now then
    return query select true, greatest(1, ceil(extract(epoch from (v_row.locked_until - v_now)))::integer), v_row.failure_count;
    return;
  elsif v_row.window_started_at <= v_now - interval '15 minutes' then
    update public.auth_login_attempts
      set failure_count = 1, window_started_at = v_now, locked_until = null, updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
  else
    update public.auth_login_attempts
      set failure_count = least(failure_count + 1, 3),
          locked_until = case when failure_count + 1 >= 3 then v_now + interval '15 minutes' else null end,
          updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
  end if;

  return query select
    coalesce(v_row.locked_until > v_now, false),
    case when v_row.locked_until > v_now then greatest(1, ceil(extract(epoch from (v_row.locked_until - v_now)))::integer) else 0 end,
    v_row.failure_count;
end;
$$;

create or replace function public.auth_login_clear(p_email_hash text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_email_hash ~ '^[0-9a-f]{64}$' then
    delete from public.auth_login_attempts where email_hash = p_email_hash;
  end if;
end;
$$;

revoke all on function public.auth_login_status(text) from public, anon, authenticated;
revoke all on function public.auth_login_failure(text) from public, anon, authenticated;
revoke all on function public.auth_login_clear(text) from public, anon, authenticated;
grant execute on function public.auth_login_status(text) to service_role;
grant execute on function public.auth_login_failure(text) to service_role;
grant execute on function public.auth_login_clear(text) to service_role;
