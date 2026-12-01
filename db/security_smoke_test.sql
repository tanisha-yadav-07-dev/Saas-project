-- Executed against a disposable PostgreSQL instance in CI after db/schema.sql.
-- Confirms RLS is enabled/forced and tenant predicates cannot be bypassed by normal app context.
DO $$
DECLARE t record;
DECLARE r record;
BEGIN
  SELECT rolsuper, rolbypassrls INTO r FROM pg_roles WHERE rolname = 'app_user';
  IF NOT FOUND OR r.rolsuper OR r.rolbypassrls THEN
    RAISE EXCEPTION 'app_user must not be SUPERUSER or BYPASSRLS';
  END IF;

  FOR t IN
    SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
  LOOP
    IF NOT t.relrowsecurity OR NOT t.relforcerowsecurity THEN
      RAISE EXCEPTION 'RLS must be enabled and forced on public table %', t.relname;
    END IF;
  END LOOP;

  IF has_table_privilege('anon', 'public.bookings', 'SELECT') OR
     has_table_privilege('authenticated', 'public.bookings', 'SELECT') THEN
    RAISE EXCEPTION 'Browser roles must not have direct table access';
  END IF;
END $$;

INSERT INTO organizations (id, slug, name) VALUES
  ('10000000-0000-4000-8000-000000000001', 'tenant-one', 'Tenant One'),
  ('10000000-0000-4000-8000-000000000002', 'tenant-two', 'Tenant Two')
ON CONFLICT (id) DO NOTHING;

INSERT INTO bookings (id, organization_id, client_name, client_email, starts_at, amount_cents)
VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'One', 'one@example.test', now() + interval '1 day', 1000),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Two', 'two@example.test', now() + interval '1 day', 1000)
ON CONFLICT (id) DO NOTHING;

SET ROLE app_user;
BEGIN;
SELECT set_config('app.current_org_id', '10000000-0000-4000-8000-000000000001', true);
SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.current_role', 'OWNER', true);

DO $$
BEGIN
  IF (SELECT count(*) FROM bookings WHERE organization_id = '10000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'Tenant owner should see exactly its own booking';
  END IF;
  IF (SELECT count(*) FROM bookings WHERE organization_id = '10000000-0000-4000-8000-000000000002') <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant booking access was not blocked';
  END IF;
  IF (SELECT count(*) FROM memberships) <> 0 THEN
    RAISE EXCEPTION 'Membership table must remain server-only';
  END IF;
END $$;

SELECT set_config('app.current_role', 'MEMBER', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM bookings) <> 0 THEN
    RAISE EXCEPTION 'Unassigned member must not see unassigned bookings';
  END IF;
END $$;
ROLLBACK;
RESET ROLE;
