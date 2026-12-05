-- Atomic per-identity login attempt reservation. Only server-side service role may access this data.
create table if not exists public.auth_login_attempts (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.auth_login_attempts enable row level security;
revoke all on public.auth_login_attempts from public, anon, authenticated;
grant all on public.auth_login_attempts to service_role;

-- Reserve an attempt atomically before calling the authentication provider. This prevents
-- concurrent requests from racing past the three-attempt limit.
create or replace function public.auth_login_reserve(p_email_hash text)
returns table(locked boolean, retry_after_seconds integer, attempts integer)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row public.auth_login_attempts%rowtype;
  v_now timestamptz := now();
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    return query select true, 900, 3;
    return;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
  select * into v_row from public.auth_login_attempts where email_hash = p_email_hash for update;

  if not found then
    insert into public.auth_login_attempts(email_hash, attempt_count, window_started_at, updated_at)
    values (p_email_hash, 1, v_now, v_now)
    returning * into v_row;
    return query select false, 0, v_row.attempt_count;
    return;
  end if;

  if v_row.locked_until is not null and v_row.locked_until > v_now then
    return query select true, greatest(1, ceil(extract(epoch from (v_row.locked_until - v_now)))::integer), v_row.attempt_count;
    return;
  end if;

  if v_row.window_started_at <= v_now - interval '15 minutes' then
    update public.auth_login_attempts
      set attempt_count = 1, window_started_at = v_now, locked_until = null, updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
    return query select false, 0, v_row.attempt_count;
    return;
  end if;

  if v_row.attempt_count >= 3 then
    update public.auth_login_attempts
      set locked_until = v_now + interval '15 minutes', updated_at = v_now
      where email_hash = p_email_hash
      returning * into v_row;
    return query select true, 900, v_row.attempt_count;
    return;
  end if;

  update public.auth_login_attempts
    set attempt_count = attempt_count + 1, updated_at = v_now
    where email_hash = p_email_hash
    returning * into v_row;

  return query select false, 0, v_row.attempt_count;
end;
$$;

-- A failed third reserved attempt immediately starts the temporary lockout.
create or replace function public.auth_login_failure(p_email_hash text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
  update public.auth_login_attempts
    set locked_until = now() + interval '15 minutes', updated_at = now()
    where email_hash = p_email_hash
      and attempt_count >= 3
      and (locked_until is null or locked_until <= now());
end;
$$;

create or replace function public.auth_login_clear(p_email_hash text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_email_hash is not null and p_email_hash ~ '^[0-9a-f]{64}$' then
    perform pg_advisory_xact_lock(hashtextextended(p_email_hash, 0));
    delete from public.auth_login_attempts where email_hash = p_email_hash;
  end if;
end;
$$;

revoke all on function public.auth_login_reserve(text) from public, anon, authenticated;
revoke all on function public.auth_login_failure(text) from public, anon, authenticated;
revoke all on function public.auth_login_clear(text) from public, anon, authenticated;
grant execute on function public.auth_login_reserve(text) to service_role;
grant execute on function public.auth_login_failure(text) to service_role;
grant execute on function public.auth_login_clear(text) to service_role;
