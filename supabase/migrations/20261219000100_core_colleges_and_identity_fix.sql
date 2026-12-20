/*
# Phase 2 Migration 7: Multi-college config, verified identity decoupling, and profile fix

## Purpose
1. Add `colleges` config table (starting with TIET / `thapar.edu`) so multi-college rollout is data-driven.
2. Decouple `public.users.id` from mutable/claimable `roll_number` and link `public.users` to `auth.users(id)` via `auth_user_id`.
3. Prevent identity takeover via `save_student_profile` (previously allowed claiming seeded `u1`..`u20` IDs or crashing on roll number edits).
4. Enable domain-verified `is_verified` promotion when `auth.users.email_confirmed_at` is set and email matches an active college domain.

## Idempotency
- Uses `IF NOT EXISTS`, `CREATE OR REPLACE`, and `ON CONFLICT DO NOTHING`.

## Rollback notes
- Drop function `public.save_student_profile(text, text, text, text, text, text, integer)`.
- Drop newly added columns (`auth_user_id`, `institution_id`, `roll_number`, `email_verified_at`) if reverting prior to Phase 2 code.
- Drop `public.colleges` after dropping FK constraints referencing it.
*/

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ========== COLLEGES CONFIG TABLE ==========
CREATE TABLE IF NOT EXISTS public.colleges (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  allowed_email_domains text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT colleges_domains_nonempty CHECK (cardinality(allowed_email_domains) >= 1)
);

ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.colleges FROM anon;
GRANT SELECT ON public.colleges TO authenticated, service_role;

DROP POLICY IF EXISTS "authenticated_select_active_colleges" ON public.colleges;
CREATE POLICY "authenticated_select_active_colleges" ON public.colleges
  FOR SELECT TO authenticated
  USING (is_active = true);

INSERT INTO public.colleges (id, slug, name, allowed_email_domains, is_active)
VALUES (
  'tiet',
  'thapar',
  'Thapar Institute of Engineering and Technology (Patiala)',
  ARRAY['thapar.edu'],
  true
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  allowed_email_domains = EXCLUDED.allowed_email_domains,
  is_active = EXCLUDED.is_active;

-- ========== LINK USERS & MULTI-COLLEGE TENANCY ==========
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  ADD COLUMN IF NOT EXISTS roll_number text,
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  ADD COLUMN IF NOT EXISTS is_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS academic_year integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_profiles_academic_year_valid') THEN
    ALTER TABLE public.student_profiles
      ADD CONSTRAINT student_profiles_academic_year_valid CHECK (academic_year BETWEEN 1 AND 8);
  END IF;
END $$;

ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id);

ALTER TABLE public.requests
  ADD COLUMN IF NOT EXISTS institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id);

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id);

-- Backfill safe links for any real pre-migration signups (never touch seeded u1..u20)
UPDATE public.users u
SET
  auth_user_id = sp.user_id,
  roll_number = sp.roll_number,
  institution_id = sp.institution_id
FROM public.student_profiles sp
WHERE u.auth_user_id IS NULL
  AND u.id = sp.roll_number
  AND u.email = sp.roll_number || '@college.local'
  AND u.id !~ '^u([1-9]|1[0-9]|20)$';

CREATE UNIQUE INDEX IF NOT EXISTS users_institution_roll_uidx
  ON public.users (institution_id, lower(roll_number))
  WHERE roll_number IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS student_profiles_institution_roll_uidx
  ON public.student_profiles (institution_id, lower(roll_number));

CREATE UNIQUE INDEX IF NOT EXISTS student_profiles_email_uidx
  ON public.student_profiles (lower(email));

-- ========== REPLACE save_student_profile SAFELY ==========
DROP FUNCTION IF EXISTS public.save_student_profile(text, text, text, text, text);

CREATE OR REPLACE FUNCTION public.save_student_profile(
  p_roll_number text,
  p_college_id text,
  p_phone_number text,
  p_hostel_name text,
  p_full_name text,
  p_department text DEFAULT 'General',
  p_academic_year integer DEFAULT 1
)
RETURNS public.student_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_email_confirmed_at timestamptz;
  v_email_domain text;
  v_matched_college_id text;
  v_is_verified boolean := false;
  v_roll text := upper(trim(p_roll_number));
  v_card_id text := trim(p_college_id);
  v_phone text := trim(p_phone_number);
  v_hostel text := trim(p_hostel_name);
  v_name text := trim(p_full_name);
  v_dept text := COALESCE(NULLIF(trim(p_department), ''), 'General');
  v_year integer := COALESCE(p_academic_year, 1);
  v_existing_profile public.student_profiles%ROWTYPE;
  v_profile public.student_profiles%ROWTYPE;
  v_marketplace_user_id text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF length(v_roll) NOT BETWEEN 3 AND 40
    OR v_roll ~ '^U([1-9]|1[0-9]|20)$'
    OR length(v_card_id) NOT BETWEEN 2 AND 80
    OR length(v_phone) NOT BETWEEN 7 AND 25
    OR length(v_hostel) NOT BETWEEN 2 AND 120
    OR length(v_name) NOT BETWEEN 2 AND 120
    OR length(v_dept) NOT BETWEEN 2 AND 80
    OR v_year NOT BETWEEN 1 AND 8 THEN
    RAISE EXCEPTION 'Invalid student profile fields' USING ERRCODE = '22023';
  END IF;

  SELECT lower(email), email_confirmed_at
  INTO v_email, v_email_confirmed_at
  FROM auth.users
  WHERE id = v_user_id;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Authenticated account not found' USING ERRCODE = 'P0002';
  END IF;

  v_email_domain := split_part(v_email, '@', 2);

  SELECT c.id INTO v_matched_college_id
  FROM public.colleges c
  WHERE c.is_active = true
    AND v_email_domain = ANY(c.allowed_email_domains)
  ORDER BY c.created_at ASC
  LIMIT 1;

  IF v_matched_college_id IS NULL THEN
    RAISE EXCEPTION 'Institutional email domain required (e.g. @thapar.edu)' USING ERRCODE = '42501';
  END IF;

  v_is_verified := (v_email_confirmed_at IS NOT NULL);

  SELECT * INTO v_existing_profile
  FROM public.student_profiles
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_profile.is_verified AND lower(v_existing_profile.roll_number) <> lower(v_roll) THEN
      RAISE EXCEPTION 'Roll number cannot be changed after verification' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.student_profiles sp
    WHERE sp.institution_id = v_matched_college_id
      AND lower(sp.roll_number) = lower(v_roll)
      AND sp.user_id <> v_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.institution_id = v_matched_college_id
      AND lower(u.roll_number) = lower(v_roll)
      AND u.auth_user_id IS DISTINCT FROM v_user_id
  ) THEN
    RAISE EXCEPTION 'Roll number is already registered to another student' USING ERRCODE = '23505';
  END IF;

  IF FOUND THEN
    UPDATE public.student_profiles
    SET
      roll_number = v_roll,
      college_id = v_card_id,
      institution_id = v_matched_college_id,
      phone_number = v_phone,
      hostel_name = v_hostel,
      full_name = v_name,
      department = v_dept,
      academic_year = v_year,
      email = v_email,
      is_verified = v_is_verified,
      email_verified_at = v_email_confirmed_at,
      updated_at = now()
    WHERE user_id = v_user_id
    RETURNING * INTO v_profile;
  ELSE
    INSERT INTO public.student_profiles (
      roll_number, user_id, college_id, institution_id, phone_number, hostel_name,
      full_name, department, academic_year, email, is_verified, email_verified_at, updated_at
    )
    VALUES (
      v_roll, v_user_id, v_card_id, v_matched_college_id, v_phone, v_hostel,
      v_name, v_dept, v_year, v_email, v_is_verified, v_email_confirmed_at, now()
    )
    RETURNING * INTO v_profile;
  END IF;

  SELECT id INTO v_marketplace_user_id
  FROM public.users
  WHERE auth_user_id = v_user_id
  FOR UPDATE;

  IF v_marketplace_user_id IS NULL THEN
    v_marketplace_user_id := v_user_id::text;
    INSERT INTO public.users (
      id, auth_user_id, institution_id, roll_number, name, email,
      college_id, department, academic_year, is_verified, email_verified_at, trust_score
    )
    VALUES (
      v_marketplace_user_id, v_user_id, v_matched_college_id, v_roll, v_name, v_email,
      v_card_id, v_dept, v_year, v_is_verified, v_email_confirmed_at, 0
    )
    ON CONFLICT (id) DO UPDATE SET
      institution_id = EXCLUDED.institution_id,
      roll_number = EXCLUDED.roll_number,
      name = EXCLUDED.name,
      email = EXCLUDED.email,
      college_id = EXCLUDED.college_id,
      department = EXCLUDED.department,
      academic_year = EXCLUDED.academic_year,
      is_verified = EXCLUDED.is_verified,
      email_verified_at = EXCLUDED.email_verified_at;
  ELSE
    UPDATE public.users
    SET
      institution_id = v_matched_college_id,
      roll_number = v_roll,
      name = v_name,
      email = v_email,
      college_id = v_card_id,
      department = v_dept,
      academic_year = v_year,
      is_verified = v_is_verified,
      email_verified_at = v_email_confirmed_at
    WHERE id = v_marketplace_user_id;
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text, text, integer) TO authenticated;
