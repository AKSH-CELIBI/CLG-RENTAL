/*
# Add signed-in student profiles

1. New table
- `student_profiles`: one profile per authenticated student.
- `roll_number` (text, primary key): the student's unique college roll number.
- `user_id` (uuid, unique): the linked Supabase Auth account.
- `college_id` (text): institutional college identifier.
- `phone_number` (text): contact number.
- `hostel_name` (text): hostel or residence name.
- `full_name` (text): display name.
- `email` (text): account email.
- `created_at` and `updated_at` (timestamptz): profile timestamps.

2. New function
- `save_student_profile`: authenticated students can create or update only their own profile. It validates the submitted fields and creates a matching marketplace user keyed by roll number.

3. Security
- Enable RLS on `student_profiles`.
- Grant authenticated users only the privileges needed for their own profile.
- Add separate SELECT, INSERT, UPDATE, and DELETE ownership policies using `auth.uid()`.
- Revoke public RPC execution and grant the profile function to authenticated users only.
- Anonymous users receive no profile access.

4. Important notes
- Existing marketplace rows are preserved.
- The existing public marketplace user table remains readable for matching and display.
- The profile table is separate and keeps phone, hostel, and college details private to the signed-in student.
*/

CREATE TABLE IF NOT EXISTS public.student_profiles (
  roll_number text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  college_id text NOT NULL,
  phone_number text NOT NULL,
  hostel_name text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_profiles_roll_number_valid CHECK (length(trim(roll_number)) BETWEEN 3 AND 40),
  CONSTRAINT student_profiles_college_id_valid CHECK (length(trim(college_id)) BETWEEN 2 AND 80),
  CONSTRAINT student_profiles_phone_valid CHECK (length(trim(phone_number)) BETWEEN 7 AND 25),
  CONSTRAINT student_profiles_hostel_valid CHECK (length(trim(hostel_name)) BETWEEN 2 AND 120),
  CONSTRAINT student_profiles_name_valid CHECK (length(trim(full_name)) BETWEEN 2 AND 120)
);

ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_profiles TO authenticated;
REVOKE ALL ON public.student_profiles FROM anon;

DROP POLICY IF EXISTS "students_select_own_profile" ON public.student_profiles;
CREATE POLICY "students_select_own_profile" ON public.student_profiles FOR SELECT
TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "students_insert_own_profile" ON public.student_profiles;
CREATE POLICY "students_insert_own_profile" ON public.student_profiles FOR INSERT
TO authenticated WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "students_update_own_profile" ON public.student_profiles;
CREATE POLICY "students_update_own_profile" ON public.student_profiles FOR UPDATE
TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "students_delete_own_profile" ON public.student_profiles;
CREATE POLICY "students_delete_own_profile" ON public.student_profiles FOR DELETE
TO authenticated USING ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.save_student_profile(
  p_roll_number text,
  p_college_id text,
  p_phone_number text,
  p_hostel_name text,
  p_full_name text
)
RETURNS public.student_profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_email text;
  v_profile public.student_profiles%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF length(trim(p_roll_number)) NOT BETWEEN 3 AND 40
    OR length(trim(p_college_id)) NOT BETWEEN 2 AND 80
    OR length(trim(p_phone_number)) NOT BETWEEN 7 AND 25
    OR length(trim(p_hostel_name)) NOT BETWEEN 2 AND 120
    OR length(trim(p_full_name)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Invalid student profile';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_user_id;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Authenticated account not found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.student_profiles
    WHERE roll_number = trim(p_roll_number) AND user_id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'Roll number is already in use';
  END IF;

  INSERT INTO public.student_profiles (
    roll_number, user_id, college_id, phone_number, hostel_name, full_name, email, updated_at
  )
  VALUES (
    trim(p_roll_number), v_user_id, trim(p_college_id), trim(p_phone_number),
    trim(p_hostel_name), trim(p_full_name), v_email, now()
  )
  ON CONFLICT (roll_number) DO UPDATE SET
    college_id = EXCLUDED.college_id,
    phone_number = EXCLUDED.phone_number,
    hostel_name = EXCLUDED.hostel_name,
    full_name = EXCLUDED.full_name,
    email = EXCLUDED.email,
    updated_at = now()
  RETURNING * INTO v_profile;

  INSERT INTO public.users (id, name, email, college_id, department, academic_year, is_verified, trust_score)
  VALUES (
    v_profile.roll_number, v_profile.full_name, v_profile.roll_number || '@college.local',
    v_profile.college_id, 'Student', 1, false, 0
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    college_id = EXCLUDED.college_id;

  RETURN v_profile;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_student_profile(text, text, text, text, text) TO authenticated;