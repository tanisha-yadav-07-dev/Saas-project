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
