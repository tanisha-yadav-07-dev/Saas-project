-- Professional self-service profile, recurring availability and portfolio.
-- Apply as the schema owner after the security-hardening migration.
BEGIN;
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
COMMIT;
