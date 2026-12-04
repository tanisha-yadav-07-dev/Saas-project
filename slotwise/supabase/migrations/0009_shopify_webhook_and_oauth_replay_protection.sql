-- One-time OAuth state consumption prevents callback replay and binds the install to
-- the initiating user, tenant and exact Shopify development store.
create table if not exists public.shopify_oauth_states (
  nonce_hash text primary key check (nonce_hash ~ '^[0-9a-f]{64}$'),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_domain text not null check (shop_domain ~ '^[a-z0-9][a-z0-9-]*\\.myshopify\\.com$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.shopify_oauth_states enable row level security;
revoke all on public.shopify_oauth_states from public, anon, authenticated;
grant all on public.shopify_oauth_states to service_role;
create index if not exists shopify_oauth_states_expiry_idx on public.shopify_oauth_states(expires_at);

-- Shopify webhook deliveries are signed but can be retried/replayed. The provider webhook ID
-- is a unique idempotency key; receipts are private and retained for incident investigation.
create table if not exists public.shopify_webhook_events (
  webhook_id text primary key,
  shop_domain text not null check (shop_domain ~ '^[a-z0-9][a-z0-9-]*\\.myshopify\\.com$'),
  topic text not null,
  received_at timestamptz not null default now()
);
alter table public.shopify_webhook_events enable row level security;
revoke all on public.shopify_webhook_events from public, anon, authenticated;
grant all on public.shopify_webhook_events to service_role;
create index if not exists shopify_webhook_events_received_idx on public.shopify_webhook_events(received_at);
