-- Executed against disposable PostgreSQL in CI after db/schema.sql.
-- Verifies forced RLS, no browser table access, signed transaction context and tenant isolation.
DO $$
DECLARE
  t record;
  r record;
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
  IF has_schema_privilege('app_user', 'app_private', 'USAGE') OR
     has_table_privilege('app_user', 'app_private.rls_context_secret', 'SELECT') THEN
    RAISE EXCEPTION 'app_user must not access the private RLS signing key';
  END IF;
END $$;

INSERT INTO app_private.rls_context_secret (singleton, secret)
VALUES (true, '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')
ON CONFLICT (singleton) DO UPDATE SET secret = EXCLUDED.secret;

INSERT INTO organizations (id, slug, name) VALUES
  ('10000000-0000-4000-8000-000000000001', 'tenant-one', 'Tenant One'),
  ('10000000-0000-4000-8000-000000000002', 'tenant-two', 'Tenant Two')
ON CONFLICT (id) DO NOTHING;

INSERT INTO bookings (id, organization_id, client_name, client_email, starts_at, amount_cents)
VALUES
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'One', 'one@example.test', now() + interval '1 day', 1000),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Two', 'two@example.test', now() + interval '1 day', 1000)
ON CONFLICT (id) DO NOTHING;

BEGIN;
SELECT set_config('app.current_txid', txid_current()::text, true);
SELECT set_config('app.current_org_id', '10000000-0000-4000-8000-000000000001', true);
SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.current_role', 'OWNER', true);
SELECT set_config(
  'app.current_signature',
  encode(public.hmac(
    convert_to(txid_current()::text || '|10000000-0000-4000-8000-000000000001||OWNER', 'UTF8'),
    convert_to('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'UTF8'),
    'sha256'
  ), 'hex'),
  true
);
SELECT current_setting('app.current_signature') AS saved_signature,
       current_setting('app.current_txid') AS saved_txid \gset
SET LOCAL ROLE app_user;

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

-- Changing tenant/role values without a new server signature must invalidate context.
SELECT set_config('app.current_org_id', '10000000-0000-4000-8000-000000000002', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM bookings) <> 0 THEN
    RAISE EXCEPTION 'Forged tenant context was accepted';
  END IF;
END $$;

SELECT set_config('app.current_role', 'SYSTEM', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM organizations) <> 0 THEN
    RAISE EXCEPTION 'Forged SYSTEM role was accepted';
  END IF;
END $$;
ROLLBACK;

-- A signature stolen from an earlier transaction must not work in a new transaction.
BEGIN;
SELECT set_config('app.current_txid', :'saved_txid', true);
SELECT set_config('app.current_org_id', '10000000-0000-4000-8000-000000000001', true);
SELECT set_config('app.current_user_id', '', true);
SELECT set_config('app.current_role', 'OWNER', true);
SELECT set_config('app.current_signature', :'saved_signature', true);
SET LOCAL ROLE app_user;
DO $$
BEGIN
  IF (SELECT count(*) FROM bookings) <> 0 THEN
    RAISE EXCEPTION 'A previous transaction signature was replayed successfully';
  END IF;
END $$;
ROLLBACK;
