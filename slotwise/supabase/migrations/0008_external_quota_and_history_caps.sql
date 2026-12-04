-- Bound provider usage and persisted user-message storage.
-- Remove the old authenticated-callable overload so clients cannot burn the shared quota directly.
drop function if exists public.consume_mimi_quota();
drop function if exists public.consume_mimi_quota(uuid);
-- The authenticated app can only consume quotas through SECURITY DEFINER RPCs;
-- raw usage tables remain inaccessible to anon/authenticated clients.

create table if not exists public.stripe_api_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  action text not null check (action in ('checkout', 'refund')),
  created_at timestamptz not null default now()
);
create index if not exists stripe_api_usage_user_action_created_idx
  on public.stripe_api_usage (user_id, action, created_at desc);
alter table public.stripe_api_usage enable row level security;
revoke all on public.stripe_api_usage from public, anon, authenticated;

create or replace function public.consume_stripe_quota(p_user_id uuid, p_action text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := p_user_id;
begin
  if auth.role() <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_action not in ('checkout', 'refund') then raise exception 'INVALID_ACTION'; end if;

  perform pg_advisory_xact_lock(4815162343);
  delete from public.stripe_api_usage where created_at < now() - interval '2 days';
  if (select count(*) from public.stripe_api_usage where created_at > now() - interval '1 minute') >= 60 then
    return 'global_limit';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_action, 4815162343));
  if p_action = 'checkout' then
    if (select count(*) from public.stripe_api_usage
        where user_id = uid and action = p_action and created_at > now() - interval '10 minutes') >= 5 then
      return 'user_checkout_limit';
    end if;
    if (select count(*) from public.stripe_api_usage
        where user_id = uid and action = p_action and created_at > now() - interval '1 day') >= 20 then
      return 'user_checkout_daily_limit';
    end if;
  else
    if (select count(*) from public.stripe_api_usage
        where user_id = uid and action = p_action and created_at > now() - interval '1 hour') >= 5 then
      return 'user_refund_limit';
    end if;
  end if;

  insert into public.stripe_api_usage(user_id, action) values (uid, p_action);
  return 'allowed';
end;
$$;
revoke all on function public.consume_stripe_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_stripe_quota(uuid, text) to service_role;

-- Keep Mimi usage rows only long enough to calculate the rolling daily limit.
alter table public.mimi_usage add column if not exists ip_hash text;
create index if not exists mimi_usage_ip_hash_created_idx on public.mimi_usage(ip_hash, created_at desc);

create or replace function public.consume_mimi_quota(p_user_id uuid, p_ip_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $
declare uid uuid := p_user_id;
begin
  if auth.role() <> 'service_role' then raise exception 'FORBIDDEN'; end if;
  if uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}
  delete from public.mimi_usage where created_at < now() - interval '2 days';

  if (select count(*) from public.mimi_usage where created_at > now() - interval '1 minute') >= 30 then return 'global_limit'; end if;
  if (select count(*) from public.mimi_usage where created_at > now() - interval '1 day') >= 150 then return 'global_daily_limit'; end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text, 4815162342));
  if (select count(*) from public.mimi_usage
      where user_id = uid and created_at > now() - interval '1 hour') >= 5 then
    return 'user_hour_limit';
  end if;
  if (select count(*) from public.mimi_usage
      where user_id = uid and created_at > now() - interval '1 day') >= 10 then
    return 'user_daily_limit';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_ip_hash, 4815162344));
  if (select count(*) from public.mimi_usage where ip_hash = p_ip_hash and created_at > now() - interval '1 day') >= 15 then return 'ip_daily_limit'; end if;
  insert into public.mimi_usage(user_id, ip_hash) values (uid, p_ip_hash);
  return 'allowed';
end;
$$;
revoke all on function public.consume_mimi_quota(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_mimi_quota(uuid, text) to service_role;

-- Serialize writes per user so concurrent requests cannot race the hourly cap.
create or replace function public.limit_messages()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is distinct from auth.uid() then
    raise exception 'FORBIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 20261204));
  if (select count(*) from public.profile_messages
      where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'RATE_LIMIT: too many messages, try again in a while';
  end if;
  return new;
end;
$$;

-- Keep no more than the latest 20 persisted profile messages for each account.
create or replace function public.prune_profile_message_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.profile_messages
  where id in (
    select id
    from public.profile_messages
    where user_id = new.user_id
    order by created_at desc, id desc
    offset 20
  );
  return null;
end;
$$;

drop trigger if exists messages_prune_history on public.profile_messages;
create trigger messages_prune_history
after insert on public.profile_messages
for each row execute function public.prune_profile_message_history();
 then raise exception 'INVALID_IP_HASH'; end if;

  perform pg_advisory_xact_lock(4815162342);
  delete from public.mimi_usage where created_at < now() - interval '2 days';

  if (select count(*) from public.mimi_usage
      where created_at > now() - interval '1 minute') >= 30 then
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
revoke all on function public.consume_mimi_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_mimi_quota(uuid) to service_role;

-- Serialize writes per user so concurrent requests cannot race the hourly cap.
create or replace function public.limit_messages()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is distinct from auth.uid() then
    raise exception 'FORBIDDEN';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 20261204));
  if (select count(*) from public.profile_messages
      where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'RATE_LIMIT: too many messages, try again in a while';
  end if;
  return new;
end;
$$;

-- Keep no more than the latest 20 persisted profile messages for each account.
create or replace function public.prune_profile_message_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.profile_messages
  where id in (
    select id
    from public.profile_messages
    where user_id = new.user_id
    order by created_at desc, id desc
    offset 20
  );
  return null;
end;
$$;

drop trigger if exists messages_prune_history on public.profile_messages;
create trigger messages_prune_history
after insert on public.profile_messages
for each row execute function public.prune_profile_message_history();
