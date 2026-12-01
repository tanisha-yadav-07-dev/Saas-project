-- Run as the schema owner. The app must connect as a separate role WITHOUT
-- BYPASSRLS/superuser:  CREATE ROLE app_user LOGIN PASSWORD '...';
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  name text NOT NULL,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text,
  stripe_account_id text UNIQUE,
  payouts_enabled boolean NOT NULL DEFAULT false,
  price_cents integer NOT NULL DEFAULT 10000 CHECK (price_cents BETWEEN 100 AND 1000000),
  availability jsonb NOT NULL DEFAULT '{"tz":"UTC","weekdays":[1,2,3,4,5],"startHour":9,"endHour":17}',
  cookie_banner jsonb NOT NULL DEFAULT '{"pixels":[]}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  org_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('OWNER', 'ADMIN', 'MEMBER')),
  PRIMARY KEY (org_id, user_id)
);
CREATE UNIQUE INDEX one_owner_per_org ON memberships (org_id) WHERE role = 'OWNER';

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  assigned_member_id uuid REFERENCES users ON DELETE SET NULL,
  client_name text NOT NULL,
  client_email text NOT NULL,
  starts_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'canceled')),
  amount_cents integer NOT NULL,
  stripe_session_id text,
  payment_intent_id text,
  private_notes text,
  scrubbed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX no_double_booking ON bookings
  (organization_id, coalesce(assigned_member_id, '00000000-0000-0000-0000-000000000000'::uuid), starts_at)
  WHERE status <> 'canceled';
CREATE INDEX bookings_client_email ON bookings (organization_id, client_email);

CREATE TABLE webhook_endpoints (
  organization_id uuid PRIMARY KEY REFERENCES organizations ON DELETE CASCADE,
  url text NOT NULL,
  secret text NOT NULL
);

CREATE TABLE usage_events (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('sms_reminder', 'ai_summary')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Row-level security -------------------------------------------------------
CREATE FUNCTION app_org()  RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.current_org_id', true), '')::uuid $$;
CREATE FUNCTION app_uid()  RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.current_user_id', true), '')::uuid $$;
CREATE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.current_role', true), '') $$;

ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
CREATE POLICY bookings_isolation ON bookings USING (
  organization_id = app_org()
  AND (app_role() IN ('OWNER', 'ADMIN', 'SYSTEM')
       OR (app_role() = 'MEMBER' AND assigned_member_id = app_uid()))
);

ALTER TABLE webhook_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_endpoints FORCE ROW LEVEL SECURITY;
CREATE POLICY webhook_endpoints_isolation ON webhook_endpoints USING (
  organization_id = app_org() AND app_role() IN ('OWNER', 'ADMIN', 'SYSTEM')
);

ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;
CREATE POLICY usage_events_isolation ON usage_events USING (
  organization_id = app_org() AND app_role() IN ('OWNER', 'ADMIN', 'SYSTEM')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
