-- Security hardening: lock the Supabase Data API, force RLS on every public table,
-- and add durable request throttling. Run as the schema owner, never as app_user.
BEGIN;

DO $$
DECLARE r record;
BEGIN
  SELECT rolsuper, rolbypassrls INTO r FROM pg_roles WHERE rolname = 'app_user';
  IF NOT FOUND THEN RAISE EXCEPTION 'Create app_user before applying this migration'; END IF;
  IF r.rolsuper OR r.rolbypassrls THEN RAISE EXCEPTION 'app_user must not be SUPERUSER or BYPASSRLS'; END IF;
END $$;

-- No browser-facing Supabase role may query application tables directly.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT EXECUTE ON FUNCTION app_org(), app_uid(), app_role() TO app_user;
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
