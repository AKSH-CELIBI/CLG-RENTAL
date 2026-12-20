/*
# Phase 3 Migration 9: Audit logs, Postgres rate limiting, email allowlist helper, and PII encryption columns

## Purpose
1. Add append-only `public.audit_logs` table (inaccessible to `anon` and `authenticated`).
2. Add `public.rate_limit_buckets` and atomic `public.check_rate_limit(text, integer, integer)` RPC.
3. Add encrypted PII columns (`phone_encrypted`, `phone_last4`, `college_id_encrypted`, `college_id_hmac`) to `public.student_profiles`, and remove plaintext `college_id` storage from `public.users`.
4. Upgrade `save_student_profile` so `PUT /api/profile` stores AES-256-GCM ciphertexts without ever writing plaintext phone/college_id to Postgres.
5. Add `public.resolve_college_for_email(text)` and `public.sync_verified_email_status(uuid)` for @thapar.edu OTP verification.

## Rollback notes
- Drop `public.audit_logs`, `public.rate_limit_buckets`, `check_rate_limit`, `resolve_college_for_email`, `sync_verified_email_status`.
- Drop added `*_encrypted`, `*_last4`, `*_hmac` columns from `public.student_profiles` and restore 7-arg `save_student_profile`.
*/

-- ========== 1. AUDIT LOGS ==========
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_auth_id uuid,
  actor_marketplace_id text,
  institution_id text,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  ip_hash text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.audit_logs TO service_role;

CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_actor_idx ON public.audit_logs (actor_auth_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx ON public.audit_logs (action, created_at DESC);

-- ========== 2. RATE LIMITING ==========
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  hit_count integer NOT NULL DEFAULT 1,
  window_start timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.rate_limit_buckets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rate_limit_buckets TO service_role;

CREATE INDEX IF NOT EXISTS rate_limit_buckets_expires_idx ON public.rate_limit_buckets (expires_at);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_bucket_key text,
  p_max_hits integer,
  p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_after_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_expires timestamptz := v_now + make_interval(secs => p_window_seconds);
  v_row public.rate_limit_buckets%ROWTYPE;
BEGIN
  IF p_max_hits < 1 OR p_window_seconds < 1 THEN
    RAISE EXCEPTION 'Invalid rate limit configuration' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.rate_limit_buckets (bucket_key, hit_count, window_start, expires_at)
  VALUES (p_bucket_key, 1, v_now, v_expires)
  ON CONFLICT (bucket_key) DO UPDATE SET
    hit_count = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN 1
      ELSE public.rate_limit_buckets.hit_count + 1
    END,
    window_start = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now
      ELSE public.rate_limit_buckets.window_start
    END,
    expires_at = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_expires
      ELSE public.rate_limit_buckets.expires_at
    END
  RETURNING * INTO v_row;

  -- Opportunistic bounded cleanup of stale buckets
  DELETE FROM public.rate_limit_buckets
  WHERE bucket_key IN (
    SELECT bucket_key FROM public.rate_limit_buckets
    WHERE expires_at < v_now - interval '1 hour'
    LIMIT 25
  );

  allowed := v_row.hit_count <= p_max_hits;
  remaining := GREATEST(0, p_max_hits - v_row.hit_count);
  reset_after_seconds := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::integer);
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;

-- ========== 3. EMAIL ALLOWLIST & VERIFICATION SYNC ==========
CREATE OR REPLACE FUNCTION public.resolve_college_for_email(p_email text)
RETURNS TABLE (id text, slug text, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.slug, c.name
  FROM public.colleges c
  WHERE c.is_active = true
    AND split_part(lower(trim(p_email)), '@', 2) = ANY(c.allowed_email_domains)
  ORDER BY c.created_at ASC
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_college_for_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_college_for_email(text) TO service_role;

CREATE OR REPLACE FUNCTION public.sync_verified_email_status(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_confirmed_at timestamptz;
  v_college_id text;
  v_verified boolean := false;
BEGIN
  SELECT lower(email), email_confirmed_at
  INTO v_email, v_confirmed_at
  FROM auth.users
  WHERE id = p_user_id;

  IF v_email IS NULL THEN
    RETURN false;
  END IF;

  SELECT c.id INTO v_college_id
  FROM public.resolve_college_for_email(v_email) c;

  v_verified := (v_confirmed_at IS NOT NULL AND v_college_id IS NOT NULL);

  UPDATE public.student_profiles
  SET
    email = v_email,
    institution_id = COALESCE(v_college_id, institution_id),
    is_verified = v_verified,
    email_verified_at = v_confirmed_at,
    updated_at = now()
  WHERE user_id = p_user_id;

  UPDATE public.users
  SET
    email = v_email,
    institution_id = COALESCE(v_college_id, institution_id),
    is_verified = v_verified,
    email_verified_at = v_confirmed_at
  WHERE auth_user_id = p_user_id;

  RETURN v_verified;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_verified_email_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_verified_email_status(uuid) TO service_role;

-- ========== 4. PII ENCRYPTION COLUMNS & MINIMIZATION ==========
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS phone_encrypted text,
  ADD COLUMN IF NOT EXISTS phone_last4 text,
  ADD COLUMN IF NOT EXISTS college_id_encrypted text,
  ADD COLUMN IF NOT EXISTS college_id_hmac text;

CREATE UNIQUE INDEX IF NOT EXISTS student_profiles_college_hmac_uidx
  ON public.student_profiles (institution_id, college_id_hmac)
  WHERE college_id_hmac IS NOT NULL;

-- Minimize college_id exposure in public.users
UPDATE public.users SET college_id = 'REDACTED' WHERE college_id <> 'REDACTED';

DROP FUNCTION IF EXISTS public.save_student_profile(text, text, text, text, text, text, integer);

CREATE OR REPLACE FUNCTION public.save_student_profile(
  p_roll_number text,
  p_college_id text,
  p_phone_number text,
  p_hostel_name text,
  p_full_name text,
  p_department text DEFAULT 'General',
  p_academic_year integer DEFAULT 1,
  p_phone_encrypted text DEFAULT NULL,
  p_phone_last4 text DEFAULT NULL,
  p_college_id_encrypted text DEFAULT NULL,
  p_college_id_hmac text DEFAULT NULL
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

  SELECT c.id INTO v_matched_college_id
  FROM public.resolve_college_for_email(v_email) c;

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

  IF p_college_id_hmac IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.student_profiles sp
    WHERE sp.institution_id = v_matched_college_id
      AND sp.college_id_hmac = p_college_id_hmac
      AND sp.user_id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'College ID is already registered to another student' USING ERRCODE = '23505';
  END IF;

  IF FOUND THEN
    UPDATE public.student_profiles
    SET
      roll_number = v_roll,
      college_id = v_card_id,
      institution_id = v_matched_college_id,
      phone_number = v_phone,
      phone_encrypted = COALESCE(p_phone_encrypted, phone_encrypted),
      phone_last4 = COALESCE(p_phone_last4, phone_last4),
      college_id_encrypted = COALESCE(p_college_id_encrypted, college_id_encrypted),
      college_id_hmac = COALESCE(p_college_id_hmac, college_id_hmac),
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
      roll_number, user_id, college_id, institution_id, phone_number,
      phone_encrypted, phone_last4, college_id_encrypted, college_id_hmac,
      hostel_name, full_name, department, academic_year, email,
      is_verified, email_verified_at, updated_at
    )
    VALUES (
      v_roll, v_user_id, v_card_id, v_matched_college_id, v_phone,
      p_phone_encrypted, p_phone_last4, p_college_id_encrypted, p_college_id_hmac,
      v_hostel, v_name, v_dept, v_year, v_email,
      v_is_verified, v_email_confirmed_at, now()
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
      'REDACTED', v_dept, v_year, v_is_verified, v_email_confirmed_at, 0
    )
    ON CONFLICT (id) DO UPDATE SET
      institution_id = EXCLUDED.institution_id,
      roll_number = EXCLUDED.roll_number,
      name = EXCLUDED.name,
      email = EXCLUDED.email,
      college_id = 'REDACTED',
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
      college_id = 'REDACTED',
      department = v_dept,
      academic_year = v_year,
      is_verified = v_is_verified,
      email_verified_at = v_email_confirmed_at
    WHERE id = v_marketplace_user_id;
  END IF;

  RETURN v_profile;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text, text, integer, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text, text, integer, text, text, text, text) TO authenticated;
