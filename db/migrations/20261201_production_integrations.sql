-- Production integrations: run once against the application database.
-- Safe to re-run. Run as the schema owner; app_user must not own tables or BYPASSRLS.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 480);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS client_phone text;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent boolean NOT NULL DEFAULT false;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS sms_consent_source text;
DROP INDEX IF EXISTS no_double_booking;
DO $$ BEGIN
  ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlapping_slots
  EXCLUDE USING gist (
    organization_id WITH =,
    (coalesce(assigned_member_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (tstzrange(starts_at, starts_at + make_interval(mins => duration_minutes), '[)')) WITH &&
  ) WHERE (status <> 'canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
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
  AND (app_role() IN ('OWNER', 'ADMIN', 'SYSTEM') OR
    (app_role() = 'MEMBER' AND EXISTS (
      SELECT 1 FROM bookings b WHERE b.id = messages.booking_id
        AND b.organization_id = app_org() AND b.assigned_member_id = app_uid()
    )))
) WITH CHECK (
  organization_id = app_org()
  AND (app_role() IN ('OWNER', 'ADMIN', 'SYSTEM') OR
    (app_role() = 'MEMBER' AND booking_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM bookings b WHERE b.id = messages.booking_id
        AND b.organization_id = app_org() AND b.assigned_member_id = app_uid()
    )))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON messages TO app_user;
