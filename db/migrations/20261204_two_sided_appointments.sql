BEGIN;
CREATE TABLE IF NOT EXISTS appointments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 requester_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 provider_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 professional_slug text NOT NULL,
 professional_name text NOT NULL,
 starts_at timestamptz NOT NULL,
 duration_minutes integer NOT NULL DEFAULT 30 CHECK(duration_minutes BETWEEN 5 AND 480),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','declined','canceled')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(requester_user_id<>provider_user_id)
);
CREATE INDEX IF NOT EXISTS appointments_requester_status ON appointments(requester_user_id,status,starts_at);
CREATE INDEX IF NOT EXISTS appointments_provider_status ON appointments(provider_user_id,status,starts_at);
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_no_overlapping_slots;
ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlapping_slots EXCLUDE USING gist
(provider_user_id WITH =,tsrange((starts_at AT TIME ZONE 'UTC'), ((starts_at AT TIME ZONE 'UTC') + (duration_minutes * interval '1 minute')), '[)') WITH &&)
WHERE(status IN ('pending','confirmed'));
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointments_server_only ON appointments;
CREATE POLICY appointments_server_only ON appointments FOR ALL TO app_user USING(app_role()='SYSTEM') WITH CHECK(app_role()='SYSTEM');
GRANT SELECT,INSERT,UPDATE,DELETE ON appointments TO app_user;
COMMIT;
