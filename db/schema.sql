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

 
-- Optional production integrations (also available as a standalone migration).
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 30
  CHECK (duration_minutes BETWEEN 5 AND 480);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS client_phone text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent boolean NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent_source text;
DROP INDEX IF EXISTS no_double_booking;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ends_at timestamptz;
UPDATE bookings
   SET ends_at = starts_at + (duration_minutes * interval '1 minute')
 WHERE ends_at IS NULL;
ALTER TABLE bookings ALTER COLUMN ends_at SET NOT NULL;

CREATE OR REPLACE FUNCTION public.set_booking_ends_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.ends_at := NEW.starts_at + (NEW.duration_minutes * interval '1 minute');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS bookings_set_ends_at ON bookings;
CREATE TRIGGER bookings_set_ends_at
BEFORE INSERT OR UPDATE ON bookings
FOR EACH ROW EXECUTE FUNCTION public.set_booking_ends_at();

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_no_overlapping_slots;
ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlapping_slots
  EXCLUDE USING gist (
    organization_id WITH =,
    (coalesce(assigned_member_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (tstzrange(starts_at, ends_at, '[)')) WITH &&
  ) WHERE (status <> 'canceled');
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  direction text NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound')),
  recipient text NOT NULL,
  subject text,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'received')),
  provider_message_id text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_org_created ON messages (organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_booking_created ON messages (booking_id, created_at DESC);
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messages_isolation ON messages;
CREATE POLICY messages_isolation ON messages USING (
  organization_id = app_org()
  AND (app_role() IN ('OWNER', 'ADMIN', 'SYSTEM')
       OR (app_role() = 'MEMBER' AND EXISTS (
         SELECT 1 FROM bookings b WHERE b.id = messages.booking_id
           AND b.organization_id = app_org() AND b.assigned_member_id = app_uid()
       )))
) WITH CHECK (
  organization_id = app_org()
  AND (app_role() IN ('OWNER', 'ADMIN', 'SYSTEM')
       OR (app_role() = 'MEMBER' AND booking_id IS NOT NULL AND EXISTS (
         SELECT 1 FROM bookings b WHERE b.id = messages.booking_id
           AND b.organization_id = app_org() AND b.assigned_member_id = app_uid()
       )))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON messages TO app_user;


-- Security baseline for fresh installs. Mirrors 20261202_security_hardening.sql.
-- Security hardening: lock the Supabase Data API, force RLS on every public table,
-- and add durable request throttling. Run as the schema owner, never as app_user.
BEGIN;

DO $$
DECLARE r record;
BEGIN
  SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication
    INTO r FROM pg_roles WHERE rolname = 'app_user';
  IF NOT FOUND THEN RAISE EXCEPTION 'Create app_user before applying this migration'; END IF;
  IF r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication THEN
    RAISE EXCEPTION 'app_user must not have superuser, BYPASSRLS, database/role creation, or replication privileges';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
      AND c.relowner = (SELECT oid FROM pg_roles WHERE rolname = 'app_user')
  ) THEN
    RAISE EXCEPTION 'app_user must not own public tables, views, materialized views, or sequences';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_auth_members m
    JOIN pg_roles granted_role ON granted_role.oid = m.roleid
    WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'app_user')
      AND (granted_role.rolsuper OR granted_role.rolbypassrls OR granted_role.rolcreaterole
           OR granted_role.rolcreatedb OR granted_role.rolreplication)
  ) THEN
    RAISE EXCEPTION 'app_user must not be a member of a privileged database role';
  END IF;
END $$;

-- Authenticate the transaction-local RLS context with a server-held HMAC.
-- app_user can set custom GUCs, so plain set_config values must never be trusted.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, app_user;
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated, app_user;

CREATE TABLE IF NOT EXISTS app_private.rls_context_secret (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  secret text NOT NULL
);
REVOKE ALL ON TABLE app_private.rls_context_secret FROM PUBLIC, anon, authenticated, app_user;

CREATE OR REPLACE FUNCTION public.app_context_valid()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $$
DECLARE
  v_txid text := current_setting('app.current_txid', true);
  v_org text := current_setting('app.current_org_id', true);
  v_user text := current_setting('app.current_user_id', true);
  v_role text := current_setting('app.current_role', true);
  v_signature text := current_setting('app.current_signature', true);
  v_secret text;
  v_expected text;
BEGIN
  SELECT secret INTO v_secret FROM app_private.rls_context_secret WHERE singleton = true;
  IF v_secret IS NULL OR length(v_secret) < 64 OR v_signature IS NULL OR v_txid IS NULL OR v_org IS NULL OR v_role IS NULL THEN
    RETURN false;
  END IF;
  IF v_txid <> txid_current()::text THEN
    RETURN false;
  END IF;
  v_expected := encode(
    public.hmac(
      convert_to(v_txid || '|' || coalesce(v_org, '') || '|' || coalesce(v_user, '') || '|' || coalesce(v_role, ''), 'UTF8'),
      convert_to(v_secret, 'UTF8'),
      'sha256'
    ),
    'hex'
  );
  RETURN v_signature = v_expected;
END;
$$;

CREATE OR REPLACE FUNCTION public.app_org()
RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT CASE WHEN public.app_context_valid()
    THEN nullif(current_setting('app.current_org_id', true), '')::uuid
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION public.app_uid()
RETURNS uuid
LANGUAGE sql STABLE
AS $$
  SELECT CASE WHEN public.app_context_valid()
    THEN nullif(current_setting('app.current_user_id', true), '')::uuid
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION public.app_role()
RETURNS text
LANGUAGE sql STABLE
AS $$
  SELECT CASE WHEN public.app_context_valid()
    THEN nullif(current_setting('app.current_role', true), '')
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.app_context_valid() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_context_valid() TO app_user;
GRANT EXECUTE ON FUNCTION public.app_org(), public.app_uid(), public.app_role() TO app_user;

-- No browser-facing Supabase role may query application tables directly.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT EXECUTE ON FUNCTION app_org(), app_uid(), app_role() TO app_user;
GRANT EXECUTE ON FUNCTION public.set_booking_ends_at() TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;

-- RLS applies to every public application table, including tables the app accesses
-- only through its server-only privileged query helper.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organizations_server_only ON organizations;
CREATE POLICY organizations_server_only ON organizations
  FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
DROP POLICY IF EXISTS users_server_only ON users;
CREATE POLICY users_server_only ON users
  FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
DROP POLICY IF EXISTS memberships_server_only ON memberships;
CREATE POLICY memberships_server_only ON memberships
  FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');

-- Existing RLS policies on bookings, messages, webhook_endpoints and usage_events
-- remain in force. Force it for all of them as well.
ALTER TABLE bookings FORCE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
ALTER TABLE webhook_endpoints FORCE ROW LEVEL SECURITY;
ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS security_rate_limits (
  bucket_key text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (bucket_key, window_start)
);
ALTER TABLE security_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE security_rate_limits FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS security_rate_limits_server_only ON security_rate_limits;
CREATE POLICY security_rate_limits_server_only ON security_rate_limits
  FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
GRANT SELECT, INSERT, UPDATE, DELETE ON security_rate_limits TO app_user;

-- Keep database default privileges locked down for future tables/functions.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

COMMIT;


-- Professional profile schema for fresh installations (mirrors migration 20261203).
CREATE TABLE IF NOT EXISTS professional_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 80),
  category text NOT NULL CHECK (category IN ('Doctors','Fitness Coaches','Coaches','Consultants')),
  specialty text NOT NULL CHECK (length(specialty) BETWEEN 2 AND 100),
  headline text NOT NULL DEFAULT '' CHECK (length(headline) <= 160),
  bio text NOT NULL DEFAULT '' CHECK (length(bio) <= 3000),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 100),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents BETWEEN 0 AND 100000000),
  years_experience integer NOT NULL DEFAULT 0 CHECK (years_experience BETWEEN 0 AND 80),
  profile_visible boolean NOT NULL DEFAULT false,
  avatar_emoji text NOT NULL DEFAULT '✦' CHECK (length(avatar_emoji) <= 8),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS professional_availability (
  user_id uuid NOT NULL REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  PRIMARY KEY (user_id, weekday),
  CHECK (start_time < end_time)
);
CREATE TABLE IF NOT EXISTS professional_portfolio (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES professional_profiles(user_id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 180),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png','image/webp','video/mp4')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 6291456),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  file_data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS professional_profiles_visible_category ON professional_profiles(category, updated_at DESC) WHERE profile_visible = true;
CREATE INDEX IF NOT EXISTS professional_portfolio_user ON professional_portfolio(user_id, created_at DESC);
ALTER TABLE professional_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE professional_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_availability FORCE ROW LEVEL SECURITY;
ALTER TABLE professional_portfolio ENABLE ROW LEVEL SECURITY;
ALTER TABLE professional_portfolio FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS professional_profiles_server_only ON professional_profiles;
CREATE POLICY professional_profiles_server_only ON professional_profiles FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
DROP POLICY IF EXISTS professional_availability_server_only ON professional_availability;
CREATE POLICY professional_availability_server_only ON professional_availability FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
DROP POLICY IF EXISTS professional_portfolio_server_only ON professional_portfolio;
CREATE POLICY professional_portfolio_server_only ON professional_portfolio FOR ALL TO app_user USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
GRANT SELECT, INSERT, UPDATE, DELETE ON professional_profiles, professional_availability, professional_portfolio TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
-- Two-sided marketplace appointments (fresh-install equivalent of 20261204 migration).
CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  professional_slug text NOT NULL,
  professional_name text NOT NULL,
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 480),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','canceled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requester_user_id <> provider_user_id)
);
CREATE INDEX IF NOT EXISTS appointments_requester_status ON appointments(requester_user_id,status,starts_at);
CREATE INDEX IF NOT EXISTS appointments_provider_status ON appointments(provider_user_id,status,starts_at);
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_no_overlapping_slots;
ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlapping_slots EXCLUDE USING gist
  (provider_user_id WITH =, tsrange((starts_at AT TIME ZONE 'UTC'), ((starts_at AT TIME ZONE 'UTC') + (duration_minutes * interval '1 minute')), '[)') WITH &&)
  WHERE (status IN ('pending','confirmed'));
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointments_server_only ON appointments;
CREATE POLICY appointments_server_only ON appointments FOR ALL TO app_user
  USING (app_role() = 'SYSTEM') WITH CHECK (app_role() = 'SYSTEM');
GRANT SELECT, INSERT, UPDATE, DELETE ON appointments TO app_user;
