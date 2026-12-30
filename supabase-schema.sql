-- =============================================================================
-- CANADA APPLICATION STATUS PORTAL (INDEPENDENT DEMONSTRATION PLATFORM)
-- Complete Supabase PostgreSQL Schema, Security Functions, RLS & Storage Setup
-- =============================================================================
-- Run this entire script inside your Supabase Dashboard -> SQL Editor -> New Query.
-- Note: Never expose your Supabase service_role key in any frontend code.

-- 1. Required Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. TABLES
-- -----------------------------------------------------------------------------

-- Table 1: admin_users (Explicitly authorized administrator accounts)
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'super_admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 2: applicants (Private full records — RLS restricts direct access to admins only)
CREATE TABLE IF NOT EXISTS public.applicants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  reference_number TEXT NOT NULL UNIQUE CHECK (char_length(trim(reference_number)) >= 3),
  age INTEGER CHECK (age IS NULL OR (age >= 0 AND age <= 125)),
  passport_number TEXT,
  phone_number TEXT,
  location TEXT NOT NULL DEFAULT 'Canada',
  application_category TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('confirmed', 'pending', 'rejected')),
  profile_image_url TEXT,
  profile_image_path TEXT,
  submission_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_published BOOLEAN NOT NULL DEFAULT TRUE
);

-- Helpful indexes for fast lookup, filtering, and sorting
CREATE INDEX IF NOT EXISTS idx_applicants_status ON public.applicants (status);
CREATE INDEX IF NOT EXISTS idx_applicants_published ON public.applicants (is_published);
CREATE INDEX IF NOT EXISTS idx_applicants_ref_lower ON public.applicants (lower(reference_number));
CREATE INDEX IF NOT EXISTS idx_applicants_name_lower ON public.applicants (lower(full_name));

-- Table 3: activity_logs (Immutable administrator audit trail)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  applicant_id UUID REFERENCES public.applicants(id) ON DELETE SET NULL,
  applicant_name TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs (created_at DESC);

-- 3. HELPER & SECURITY FUNCTIONS
-- -----------------------------------------------------------------------------

-- Auto-update updated_at timestamp on applicants update
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_applicants_updated_at ON public.applicants;
CREATE TRIGGER trg_applicants_updated_at
  BEFORE UPDATE ON public.applicants
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Verify whether the current authenticated user is an authorized admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE id = auth.uid()
      AND role IN ('admin', 'super_admin')
  );
$$;

-- Mask passport numbers so full values are never exposed publicly
CREATE OR REPLACE FUNCTION public.mask_passport(raw_passport TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  cleaned TEXT;
BEGIN
  IF raw_passport IS NULL OR trim(raw_passport) = '' THEN
    RETURN NULL;
  END IF;

  cleaned := regexp_replace(trim(raw_passport), '\s+', '', 'g');

  IF char_length(cleaned) <= 4 THEN
    RETURN repeat('•', char_length(cleaned));
  END IF;

  RETURN repeat('•', GREATEST(4, char_length(cleaned) - 4)) || right(cleaned, 4);
END;
$$;

-- Public-safe RPC function returning ONLY published records with private fields masked/omitted
-- Calling supabase.rpc('get_public_applicants') guarantees raw phone_number and passport_number
-- are NEVER transmitted to public visitors over the network.
CREATE OR REPLACE FUNCTION public.get_public_applicants()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  reference_number TEXT,
  age INTEGER,
  masked_passport TEXT,
  phone_display TEXT,
  location TEXT,
  application_category TEXT,
  status TEXT,
  profile_image_url TEXT,
  submission_date TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.full_name,
    a.reference_number,
    a.age,
    public.mask_passport(a.passport_number) AS masked_passport,
    'Private Information'::TEXT AS phone_display,
    COALESCE(NULLIF(trim(a.location), ''), 'Canada') AS location,
    a.application_category,
    a.status,
    a.profile_image_url,
    a.submission_date,
    a.updated_at
  FROM public.applicants a
  WHERE a.is_published = TRUE
  ORDER BY
    CASE a.status
      WHEN 'confirmed' THEN 1
      WHEN 'pending' THEN 2
      WHEN 'rejected' THEN 3
      ELSE 4
    END,
    a.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_public_applicants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_applicants() TO anon, authenticated;

-- Optional read-only public view backed by the safe function
CREATE OR REPLACE VIEW public.public_applicants AS
SELECT * FROM public.get_public_applicants();

GRANT SELECT ON public.public_applicants TO anon, authenticated;

-- 4. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------

ALTER TABLE public.applicants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies safely if re-running script
DROP POLICY IF EXISTS "Admins can read all applicants" ON public.applicants;
DROP POLICY IF EXISTS "Admins can insert applicants" ON public.applicants;
DROP POLICY IF EXISTS "Admins can update applicants" ON public.applicants;
DROP POLICY IF EXISTS "Admins can delete applicants" ON public.applicants;

DROP POLICY IF EXISTS "Admins can read own admin record" ON public.admin_users;
DROP POLICY IF EXISTS "Super admins can manage admin_users" ON public.admin_users;

DROP POLICY IF EXISTS "Admins can read activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins can insert activity logs" ON public.activity_logs;

-- APPLICANTS policies (strictly admin-only direct access; public uses get_public_applicants())
CREATE POLICY "Admins can read all applicants"
  ON public.applicants FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can insert applicants"
  ON public.applicants FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update applicants"
  ON public.applicants FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can delete applicants"
  ON public.applicants FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ADMIN_USERS policies (users can only inspect their own row to check authorization)
CREATE POLICY "Admins can read own admin record"
  ON public.admin_users FOR SELECT
  TO authenticated
  USING (id = auth.uid());

-- ACTIVITY_LOGS policies (admins read all; insert only as themselves; immutable - no update/delete)
CREATE POLICY "Admins can read activity logs"
  ON public.activity_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins can insert activity logs"
  ON public.activity_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() AND admin_id = auth.uid());

-- Lock down direct table privileges for anonymous role
REVOKE ALL ON public.applicants FROM anon;
REVOKE ALL ON public.admin_users FROM anon;
REVOKE ALL ON public.activity_logs FROM anon;

-- 5. SUPABASE STORAGE BUCKET: applicant-photos
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'applicant-photos',
  'applicant-photos',
  TRUE,
  5242880, -- 5 MB max file size
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage RLS policies
DROP POLICY IF EXISTS "Public can view approved applicant photos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload applicant photos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update applicant photos" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete applicant photos" ON storage.objects;

CREATE POLICY "Public can view approved applicant photos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'applicant-photos');

CREATE POLICY "Admins can upload applicant photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'applicant-photos' AND public.is_admin());

CREATE POLICY "Admins can update applicant photos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'applicant-photos' AND public.is_admin())
  WITH CHECK (bucket_id = 'applicant-photos' AND public.is_admin());

CREATE POLICY "Admins can delete applicant photos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'applicant-photos' AND public.is_admin());

-- 6. REALTIME CONFIGURATION (Admin Dashboard Sync)
-- -----------------------------------------------------------------------------
-- Note: Adding public.applicants to supabase_realtime allows authenticated admins
-- (subject to RLS) to receive live table updates. Public visitors listen on the
-- non-sensitive Broadcast channel 'portal-updates' and re-fetch get_public_applicants().
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'applicants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.applicants;
  END IF;
END $$;

-- 7. INITIAL ADMINISTRATOR BOOTSTRAP (MANUAL STEP)
-- -----------------------------------------------------------------------------
-- 1. Go to Supabase Dashboard -> Authentication -> Users -> Add user.
-- 2. Create your administrator account with email & strong password.
-- 3. Copy the newly created user's UUID and run:
--
--    INSERT INTO public.admin_users (id, email, role)
--    VALUES ('PASTE-AUTH-USER-UUID-HERE', 'admin@yourdomain.com', 'super_admin')
--    ON CONFLICT (id) DO NOTHING;
--
-- Public self-registration for administrators is intentionally disabled.
