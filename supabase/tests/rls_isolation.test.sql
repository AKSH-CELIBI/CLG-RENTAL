-- pgTAP RLS Isolation Test Suite for CLG-RENTAL
-- Run via: supabase test db

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(14);

-- Seed isolated test fixtures inside transaction (rolled back at end)
INSERT INTO public.colleges (id, slug, name, allowed_email_domains, is_active)
VALUES ('nitj', 'nitj', 'NIT Jalandhar (Test)', ARRAY['nitj.ac.in'], true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, aud, role, created_at, updated_at)
VALUES
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'alice@thapar.edu', 'x', now(), 'authenticated', 'authenticated', now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'bob@thapar.edu', 'x', now(), 'authenticated', 'authenticated', now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'charlie@nitj.ac.in', 'x', now(), 'authenticated', 'authenticated', now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.users (id, auth_user_id, institution_id, roll_number, name, email, college_id, department, academic_year, is_verified, trust_score)
VALUES
  ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'tiet', 'R1001', 'Alice', 'alice@thapar.edu', 'REDACTED', 'CSE', 3, true, 5),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'tiet', 'R1002', 'Bob', 'bob@thapar.edu', 'REDACTED', 'ECE', 2, true, 5),
  ('33333333-3333-3333-3333-333333333333', '33333333-3333-3333-3333-333333333333', 'nitj', 'R2001', 'Charlie', 'charlie@nitj.ac.in', 'REDACTED', 'ME', 4, true, 5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.student_profiles (roll_number, user_id, college_id, institution_id, phone_number, hostel_name, full_name, email, is_verified)
VALUES
  ('R1001', '11111111-1111-1111-1111-111111111111', 'REDACTED', 'tiet', '••••••1111', 'Hostel A', 'Alice', 'alice@thapar.edu', true),
  ('R1002', '22222222-2222-2222-2222-222222222222', 'REDACTED', 'tiet', '••••••2222', 'Hostel B', 'Bob', 'bob@thapar.edu', true)
ON CONFLICT (roll_number) DO NOTHING;

INSERT INTO public.items (id, institution_id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state)
VALUES
  ('test-item-bob', 'tiet', '22222222-2222-2222-2222-222222222222', 'Bob Multimeter', 'Lab Equipment', 50, 200, 1500, false, 'RENTAL_REQUESTED')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.requests (id, institution_id, requester_id, idempotency_key, title, category, description, duration_days, max_budget_per_day, urgency)
VALUES
  ('test-req-bob', 'tiet', '22222222-2222-2222-2222-222222222222', 'test-idem-bob', 'Need Calculator', 'Electronics', 'Exam', 2, 20, 'HIGH')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.contracts (id, item_id, borrower_id, owner_id, borrower_auth_id, owner_auth_id, institution_id, start_date, end_date, agreed_daily_rate, deposit_amount, state)
VALUES
  ('test-contract-bob-charlie', 'test-item-bob', '33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', '33333333-3333-3333-3333-333333333333', '22222222-2222-2222-2222-222222222222', 'tiet', CURRENT_DATE + 1, CURRENT_DATE + 3, 50, 200, 'RENTAL_REQUESTED')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.offers (id, request_id, item_id, owner_id, owner_auth_id, institution_id, proposed_daily_rate, message, status)
VALUES
  ('test-offer-bob-req', 'test-req-bob', 'test-item-bob', '22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222222', 'tiet', 15, 'Private offer', 'PENDING')
ON CONFLICT (id) DO NOTHING;

-- 1-4: Verify ANON is completely blocked from reading tables
SET LOCAL ROLE anon;

SELECT throws_ok(
  'SELECT count(*) FROM public.users',
  '42501',
  NULL,
  'anon cannot read public.users'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.student_profiles',
  '42501',
  NULL,
  'anon cannot read public.student_profiles'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.contracts',
  '42501',
  NULL,
  'anon cannot read public.contracts'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.audit_logs',
  '42501',
  NULL,
  'anon cannot read public.audit_logs'
);

-- 5-11: Verify authenticated Alice cannot read Bob's private data
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.student_profiles WHERE user_id = '22222222-2222-2222-2222-222222222222'),
  0,
  'Alice cannot read Bob student_profiles'
);

SELECT is(
  (SELECT count(*)::int FROM public.users WHERE auth_user_id = '22222222-2222-2222-2222-222222222222'),
  0,
  'Alice cannot read Bob private users row'
);

SELECT is(
  (SELECT count(*)::int FROM public.contracts WHERE id = 'test-contract-bob-charlie'),
  0,
  'Alice cannot read contracts she is not a party to'
);

SELECT is(
  (SELECT count(*)::int FROM public.offers WHERE id = 'test-offer-bob-req'),
  0,
  'Alice cannot read offers on Bob requests'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.audit_logs',
  '42501',
  NULL,
  'authenticated users cannot read audit_logs'
);

SELECT throws_ok(
  $$UPDATE public.student_profiles SET roll_number = 'HACKED' WHERE user_id = '11111111-1111-1111-1111-111111111111'$$,
  '42501',
  NULL,
  'authenticated users cannot directly UPDATE student_profiles via PostgREST'
);

SELECT throws_ok(
  $$INSERT INTO public.contracts (id, item_id, borrower_id, owner_id, start_date, end_date) VALUES ('hack', 'test-item-bob', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', CURRENT_DATE, CURRENT_DATE + 1)$$,
  '42501',
  NULL,
  'authenticated users cannot directly INSERT contracts'
);

-- 12-14: Verify cross-college isolation (Charlie @ nitj cannot see TIET items, requests, or user cards)
SELECT set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.items WHERE institution_id = 'tiet'),
  0,
  'NITJ student cannot select TIET items'
);

SELECT is(
  (SELECT count(*)::int FROM public.requests WHERE institution_id = 'tiet'),
  0,
  'NITJ student cannot select TIET requests'
);

SELECT is(
  (SELECT count(*)::int FROM public.campus_user_cards WHERE institution_id = 'tiet'),
  0,
  'NITJ student cannot select TIET user cards'
);

SELECT * FROM finish();
ROLLBACK;
