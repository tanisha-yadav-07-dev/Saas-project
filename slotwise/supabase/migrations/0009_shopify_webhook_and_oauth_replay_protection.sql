-- Server-only Shopify OAuth state and webhook idempotency.
create table if not exists public.shopify_oauth_states (
  nonce_hash text primary key check (nonce_hash ~ '^[0-9a-f]{64}$'),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_domain text not null check (shop_domain ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.shopify_oauth_states enable row level security;
revoke all on public.shopify_oauth_states from public, anon, authenticated;
grant all on public.shopify_oauth_states to service_role;
create index if not exists shopify_oauth_states_expiry_idx on public.shopify_oauth_states(expires_at);

create table if not exists public.shopify_webhook_events (
  webhook_id text primary key,
  shop_domain text not null check (shop_domain ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'),
  topic text not null,
  received_at timestamptz not null default now()
);
alter table public.shopify_webhook_events enable row level security;
revoke all on public.shopify_webhook_events from public, anon, authenticated;
grant all on public.shopify_webhook_events to service_role;
create index if not exists shopify_webhook_events_received_idx on public.shopify_webhook_events(received_at);

-- Idempotency receipt and uninstall action commit in one transaction.
create or replace function public.process_shopify_uninstall(
  p_webhook_id text,
  p_shop_domain text,
  p_topic text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'FORBIDDEN'; end if;
  if p_webhook_id is null or length(p_webhook_id) > 200 then raise exception 'INVALID_WEBHOOK_ID'; end if;
  if p_topic <> 'app/uninstalled' then raise exception 'INVALID_WEBHOOK_TOPIC'; end if;
  if p_shop_domain is null or p_shop_domain !~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$' then
    raise exception 'INVALID_SHOP_DOMAIN';
  end if;

  delete from public.shopify_webhook_events
  where received_at < now() - interval '90 days';

  insert into public.shopify_webhook_events(id, shop_domain, topic)
  values (p_webhook_id, p_shop_domain, p_topic)
  on conflict (id) do nothing;

  if not found then return 'duplicate'; end if;

  delete from public.shopify_connections where shop_domain = p_shop_domain;
  return 'processed';
end;
$$;
revoke all on function public.process_shopify_uninstall(text, text, text) from public, anon, authenticated;
grant execute on function public.process_shopify_uninstall(text, text, text) to service_role;
