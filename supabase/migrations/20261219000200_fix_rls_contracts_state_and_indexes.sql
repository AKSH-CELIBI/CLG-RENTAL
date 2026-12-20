/*
# Phase 2 Migration 8: Purge production dummy seed data, tighten RLS, fix contract state machine, add offers & indexes

## Purpose
1. Remove dummy seed rows (`u1`..`u20`, `i1`..`i25`, `r1`..`r20`, `c1`..`c10`) from production migrations (moved to `supabase/seed.sql` for local/dev only).
2. Lock down RLS across `users`, `items`, `requests`, `contracts`, `student_profiles`, and new `offers` table:
   - Revoke all direct `anon` table access (no anonymous PostgREST scraping).
   - Restrict `contracts` `SELECT` strictly to borrower or owner via `auth.uid()`.
   - Revoke direct `INSERT`/`UPDATE`/`DELETE` on `student_profiles` from `authenticated` (must go through `save_student_profile`).
   - Expose minimal non-PII user display data via `public.campus_user_cards`.
3. Fix the contract lifecycle state machine:
   - Separate terminal/cancellation/rejection states (`COMPLETED`, `REJECTED`, `CANCELLED`, `DISPUTED`) from item availability (`AVAILABLE`, `AVAILABLE_AGAIN`).
   - Prevent double-booking with a PostgreSQL `EXCLUDE USING gist` date-range constraint on `contracts`.
   - Replace `advance_rental_contract` with role-aware `transition_rental_contract(text, uuid, text, text)`.
   - Upgrade `create_rental_request` to enforce `is_verified = true`, forbid self-rental, use `gen_random_uuid()`, and validate future dates.
4. Add `offers` table for reverse-marketplace responses + atomic `create_rental_offer` / `accept_rental_offer` RPCs.
5. Scope `requests` idempotency key to `(requester_id, idempotency_key)`.
6. Add performance indexes and SQL `get_platform_analytics` RPC.

## Rollback notes
- Re-insert seed rows from `supabase/seed.sql` if needed in dev.
- Drop `offers` table, `campus_user_cards` view, `get_platform_analytics`, `transition_rental_contract`, `create_rental_offer`, `accept_rental_offer`.
- Drop `contracts_no_date_overlap` exclusion constraint and restore previous `contracts_state_check` if reverting code.
*/

-- ========== 1. PURGE DUMMY SEED DATA FROM PRODUCTION ==========
DELETE FROM public.contracts
WHERE id ~ '^c([1-9]|10)$'
  AND borrower_id ~ '^u([1-9]|1[0-9]|20)$'
  AND owner_id ~ '^u([1-9]|1[0-9]|20)$';

DELETE FROM public.requests
WHERE id ~ '^r([1-9]|1[0-9]|20)$'
  AND requester_id ~ '^u([1-9]|1[0-9]|20)$';

DELETE FROM public.items
WHERE id ~ '^i([1-9]|1[0-9]|2[0-5])$'
  AND owner_id ~ '^u([1-9]|1[0-9]|20)$';

DELETE FROM public.users
WHERE id ~ '^u([1-9]|1[0-9]|20)$'
  AND auth_user_id IS NULL;

-- ========== 2. CONTRACT SCHEMA & STATE MACHINE HARDENING ==========
UPDATE public.contracts
SET state = 'COMPLETED'
WHERE state = 'AVAILABLE_AGAIN';

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS borrower_auth_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS owner_auth_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS request_id text REFERENCES public.requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejected_reason text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.contracts c
SET
  borrower_auth_id = COALESCE(c.borrower_auth_id, ub.auth_user_id),
  owner_auth_id = COALESCE(c.owner_auth_id, uo.auth_user_id)
FROM public.users ub, public.users uo
WHERE c.borrower_id = ub.id
  AND c.owner_id = uo.id
  AND (c.borrower_auth_id IS NULL OR c.owner_auth_id IS NULL);

ALTER TABLE public.contracts DROP CONSTRAINT IF EXISTS contracts_state_check;
ALTER TABLE public.contracts
  ADD CONSTRAINT contracts_state_check
  CHECK (state IN ('RENTAL_REQUESTED', 'APPROVED', 'CURRENTLY_RENTED', 'RETURNED', 'COMPLETED', 'REJECTED', 'CANCELLED', 'DISPUTED'));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_no_self_rental') THEN
    ALTER TABLE public.contracts
      ADD CONSTRAINT contracts_no_self_rental CHECK (borrower_id <> owner_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_no_date_overlap') THEN
    ALTER TABLE public.contracts
      ADD CONSTRAINT contracts_no_date_overlap
      EXCLUDE USING gist (
        item_id WITH =,
        daterange(start_date, end_date, '[]') WITH &&
      )
      WHERE (state IN ('RENTAL_REQUESTED', 'APPROVED', 'CURRENTLY_RENTED', 'RETURNED', 'DISPUTED'));
  END IF;
END $$;

-- ========== 3. REQUEST IDEMPOTENCY SCOPING ==========
DROP INDEX IF EXISTS public.requests_idempotency_key_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS requests_requester_idempotency_uidx
  ON public.requests (requester_id, idempotency_key);

-- ========== 4. REVERSE-MARKETPLACE OFFERS TABLE ==========
CREATE TABLE IF NOT EXISTS public.offers (
  id text PRIMARY KEY DEFAULT ('o' || gen_random_uuid()::text),
  request_id text NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  item_id text NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  owner_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  owner_auth_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  proposed_daily_rate numeric NOT NULL CHECK (proposed_daily_rate >= 0),
  message text NOT NULL DEFAULT '' CHECK (length(message) <= 500),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS offers_unique_pending_item_request_uidx
  ON public.offers (request_id, item_id)
  WHERE status = 'PENDING';

ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;

-- ========== 5. STRICT RLS POLICIES ACROSS ALL TABLES ==========
-- Helper for institution lookup without recursion
CREATE OR REPLACE FUNCTION public.current_user_institution_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT institution_id FROM public.users WHERE auth_user_id = auth.uid() LIMIT 1),
    'tiet'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_institution_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_institution_id() TO authenticated, service_role;

-- Revoke all direct anon access across tables
REVOKE ALL ON public.users, public.items, public.requests, public.contracts, public.student_profiles, public.offers FROM anon;

-- users: authenticated users can read ONLY their own full row directly; public display goes through campus_user_cards
DROP POLICY IF EXISTS "anon_select_users" ON public.users;
DROP POLICY IF EXISTS "users_select_own" ON public.users;
REVOKE INSERT, UPDATE, DELETE ON public.users FROM anon, authenticated;
GRANT SELECT ON public.users TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO service_role;

CREATE POLICY "users_select_own" ON public.users
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = auth_user_id);

-- Minimal non-PII campus user card view (no email, phone, or college_id), scoped to caller's institution
CREATE OR REPLACE VIEW public.campus_user_cards AS
SELECT
  id,
  institution_id,
  name,
  department,
  academic_year,
  is_verified,
  trust_score
FROM public.users
WHERE institution_id = public.current_user_institution_id();

REVOKE ALL ON public.campus_user_cards FROM anon;
GRANT SELECT ON public.campus_user_cards TO authenticated, service_role;

-- student_profiles: SELECT own only; direct INSERT/UPDATE/DELETE revoked (must use save_student_profile RPC)
REVOKE INSERT, UPDATE, DELETE ON public.student_profiles FROM anon, authenticated;
GRANT SELECT ON public.student_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_profiles TO service_role;
DROP POLICY IF EXISTS "students_insert_own_profile" ON public.student_profiles;
DROP POLICY IF EXISTS "students_update_own_profile" ON public.student_profiles;
DROP POLICY IF EXISTS "students_delete_own_profile" ON public.student_profiles;

-- items: authenticated campus read only; writes via service_role API routes
DROP POLICY IF EXISTS "anon_select_items" ON public.items;
DROP POLICY IF EXISTS "authenticated_select_campus_items" ON public.items;
GRANT SELECT ON public.items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.items TO service_role;

CREATE POLICY "authenticated_select_campus_items" ON public.items
  FOR SELECT TO authenticated
  USING (institution_id = public.current_user_institution_id());

-- requests: authenticated campus read only; writes via service_role API routes
DROP POLICY IF EXISTS "anon_select_requests" ON public.requests;
DROP POLICY IF EXISTS "authenticated_select_campus_requests" ON public.requests;
GRANT SELECT ON public.requests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.requests TO service_role;

CREATE POLICY "authenticated_select_campus_requests" ON public.requests
  FOR SELECT TO authenticated
  USING (institution_id = public.current_user_institution_id());

-- contracts: STRICT participant-only SELECT
DROP POLICY IF EXISTS "anon_select_contracts" ON public.contracts;
DROP POLICY IF EXISTS "contracts_select_participants" ON public.contracts;
GRANT SELECT ON public.contracts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contracts TO service_role;

CREATE POLICY "contracts_select_participants" ON public.contracts
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = borrower_auth_id OR (select auth.uid()) = owner_auth_id);

-- offers: visible to offer owner or request creator
DROP POLICY IF EXISTS "offers_select_participants" ON public.offers;
GRANT SELECT ON public.offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.offers TO service_role;

CREATE POLICY "offers_select_participants" ON public.offers
  FOR SELECT TO authenticated
  USING (
    (select auth.uid()) = owner_auth_id
    OR EXISTS (
      SELECT 1
      FROM public.requests r
      JOIN public.users u ON u.id = r.requester_id
      WHERE r.id = offers.request_id
        AND u.auth_user_id = (select auth.uid())
    )
  );

-- ========== 6. TRANSACTIONAL RPCs ==========
DROP FUNCTION IF EXISTS public.create_rental_request(text, text, date, date);
DROP FUNCTION IF EXISTS public.advance_rental_contract(text);

CREATE OR REPLACE FUNCTION public.create_rental_request(
  p_item_id text,
  p_borrower_auth_id uuid,
  p_start_date date,
  p_end_date date,
  p_request_id text DEFAULT NULL
)
RETURNS public.contracts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_borrower public.users%ROWTYPE;
  v_item public.items%ROWTYPE;
  v_owner_auth_id uuid;
  v_contract public.contracts%ROWTYPE;
BEGIN
  IF p_borrower_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date OR p_start_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Invalid rental dates' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_borrower
  FROM public.users
  WHERE auth_user_id = p_borrower_auth_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Complete your student profile first' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_borrower.is_verified THEN
    RAISE EXCEPTION 'Verified institutional email is required before renting' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_item
  FROM public.items
  WHERE id = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_item.institution_id <> v_borrower.institution_id THEN
    RAISE EXCEPTION 'Cross-campus rentals are not enabled' USING ERRCODE = '42501';
  END IF;

  IF v_item.owner_id = v_borrower.id THEN
    RAISE EXCEPTION 'You cannot rent your own item' USING ERRCODE = '22023';
  END IF;

  IF v_item.current_state NOT IN ('AVAILABLE', 'AVAILABLE_AGAIN') THEN
    RAISE EXCEPTION 'Item is not open for new requests' USING ERRCODE = 'P0001';
  END IF;

  SELECT auth_user_id INTO v_owner_auth_id
  FROM public.users
  WHERE id = v_item.owner_id;

  INSERT INTO public.contracts (
    id, item_id, borrower_id, owner_id, borrower_auth_id, owner_auth_id,
    institution_id, request_id, start_date, end_date,
    agreed_daily_rate, deposit_amount, state, e_signature_hash, updated_at
  )
  VALUES (
    'c' || gen_random_uuid()::text,
    v_item.id, v_borrower.id, v_item.owner_id, p_borrower_auth_id, v_owner_auth_id,
    v_item.institution_id, p_request_id, p_start_date, p_end_date,
    v_item.daily_rate, v_item.security_deposit, 'RENTAL_REQUESTED', NULL, now()
  )
  RETURNING * INTO v_contract;

  UPDATE public.items
  SET current_state = 'RENTAL_REQUESTED'
  WHERE id = v_item.id;

  RETURN v_contract;
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_rental_contract(
  p_contract_id text,
  p_actor_auth_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS public.contracts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_next_contract_state text;
  v_next_item_state text;
  v_sig text;
BEGIN
  IF p_actor_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_contract
  FROM public.contracts
  WHERE id = p_contract_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_actor_auth_id <> v_contract.borrower_auth_id AND p_actor_auth_id <> v_contract.owner_auth_id THEN
    RAISE EXCEPTION 'You are not a participant in this contract' USING ERRCODE = '42501';
  END IF;

  v_sig := v_contract.e_signature_hash;

  CASE p_action
    WHEN 'APPROVE' THEN
      IF p_actor_auth_id <> v_contract.owner_auth_id THEN
        RAISE EXCEPTION 'Only the item owner can approve this request' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state <> 'RENTAL_REQUESTED' THEN
        RAISE EXCEPTION 'Contract cannot be approved from current state' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'APPROVED';
      v_next_item_state := 'APPROVED';

    WHEN 'REJECT' THEN
      IF p_actor_auth_id <> v_contract.owner_auth_id THEN
        RAISE EXCEPTION 'Only the item owner can reject this request' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state <> 'RENTAL_REQUESTED' THEN
        RAISE EXCEPTION 'Only pending requests can be rejected' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'REJECTED';
      v_next_item_state := 'AVAILABLE_AGAIN';

    WHEN 'CANCEL' THEN
      IF p_actor_auth_id <> v_contract.borrower_auth_id THEN
        RAISE EXCEPTION 'Only the borrower can cancel this booking' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state NOT IN ('RENTAL_REQUESTED', 'APPROVED') THEN
        RAISE EXCEPTION 'Booking can no longer be cancelled after handover' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'CANCELLED';
      v_next_item_state := 'AVAILABLE_AGAIN';

    WHEN 'START_RENTAL' THEN
      IF p_actor_auth_id <> v_contract.borrower_auth_id THEN
        RAISE EXCEPTION 'Only the borrower can confirm handover receipt' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state <> 'APPROVED' THEN
        RAISE EXCEPTION 'Contract must be approved before handover' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'CURRENTLY_RENTED';
      v_next_item_state := 'CURRENTLY_RENTED';
      v_sig := COALESCE(v_sig, 'sig_' || encode(sha256((v_contract.id || ':' || p_actor_auth_id::text || ':' || now()::text)::bytea), 'hex'));

    WHEN 'INITIATE_RETURN' THEN
      IF p_actor_auth_id <> v_contract.borrower_auth_id THEN
        RAISE EXCEPTION 'Only the borrower can mark the item as returned' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state <> 'CURRENTLY_RENTED' THEN
        RAISE EXCEPTION 'Only active rentals can start return' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'RETURNED';
      v_next_item_state := 'RETURNED';

    WHEN 'CONFIRM_RETURN' THEN
      IF p_actor_auth_id <> v_contract.owner_auth_id THEN
        RAISE EXCEPTION 'Only the item owner can confirm item condition and release deposit' USING ERRCODE = '42501';
      END IF;
      IF v_contract.state <> 'RETURNED' THEN
        RAISE EXCEPTION 'Item must be marked returned before owner confirmation' USING ERRCODE = 'P0001';
      END IF;
      v_next_contract_state := 'COMPLETED';
      v_next_item_state := 'AVAILABLE_AGAIN';

    ELSE
      RAISE EXCEPTION 'Unsupported contract action' USING ERRCODE = '22023';
  END CASE;

  UPDATE public.contracts
  SET
    state = v_next_contract_state,
    e_signature_hash = v_sig,
    rejected_reason = COALESCE(NULLIF(trim(p_reason), ''), rejected_reason),
    updated_at = now()
  WHERE id = v_contract.id
  RETURNING * INTO v_contract;

  UPDATE public.items
  SET current_state = v_next_item_state
  WHERE id = v_contract.item_id;

  RETURN v_contract;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_rental_offer(
  p_request_id text,
  p_item_id text,
  p_owner_auth_id uuid,
  p_proposed_daily_rate numeric,
  p_message text DEFAULT ''
)
RETURNS public.offers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner public.users%ROWTYPE;
  v_req public.requests%ROWTYPE;
  v_item public.items%ROWTYPE;
  v_offer public.offers%ROWTYPE;
BEGIN
  IF p_owner_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_owner FROM public.users WHERE auth_user_id = p_owner_auth_id;
  IF NOT FOUND OR NOT v_owner.is_verified THEN
    RAISE EXCEPTION 'Verified student profile required to send an offer' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.requester_id = v_owner.id THEN
    RAISE EXCEPTION 'You cannot respond to your own request' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_item FROM public.items WHERE id = p_item_id;
  IF NOT FOUND OR v_item.owner_id <> v_owner.id THEN
    RAISE EXCEPTION 'You can only offer an item you own' USING ERRCODE = '42501';
  END IF;

  IF v_item.current_state NOT IN ('AVAILABLE', 'AVAILABLE_AGAIN') THEN
    RAISE EXCEPTION 'This item is currently unavailable' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.offers (
    request_id, item_id, owner_id, owner_auth_id, institution_id, proposed_daily_rate, message
  )
  VALUES (
    v_req.id, v_item.id, v_owner.id, p_owner_auth_id, v_owner.institution_id, p_proposed_daily_rate, COALESCE(trim(p_message), '')
  )
  RETURNING * INTO v_offer;

  UPDATE public.requests
  SET offers_count = offers_count + 1
  WHERE id = v_req.id;

  RETURN v_offer;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_rental_offer(
  p_offer_id text,
  p_requester_auth_id uuid,
  p_start_date date,
  p_end_date date
)
RETURNS public.contracts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_offer public.offers%ROWTYPE;
  v_req public.requests%ROWTYPE;
  v_requester public.users%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
BEGIN
  IF p_requester_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_requester FROM public.users WHERE auth_user_id = p_requester_auth_id;
  IF NOT FOUND OR NOT v_requester.is_verified THEN
    RAISE EXCEPTION 'Verified student profile required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_offer FROM public.offers WHERE id = p_offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Offer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_offer.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Offer is no longer pending' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_req FROM public.requests WHERE id = v_offer.request_id FOR UPDATE;
  IF NOT FOUND OR v_req.requester_id <> v_requester.id THEN
    RAISE EXCEPTION 'Only the request creator can accept an offer' USING ERRCODE = '42501';
  END IF;

  v_contract := public.create_rental_request(
    v_offer.item_id,
    p_requester_auth_id,
    p_start_date,
    p_end_date,
    v_req.id
  );

  UPDATE public.contracts
  SET agreed_daily_rate = v_offer.proposed_daily_rate
  WHERE id = v_contract.id
  RETURNING * INTO v_contract;

  UPDATE public.offers SET status = 'ACCEPTED' WHERE id = v_offer.id;
  UPDATE public.offers SET status = 'DECLINED' WHERE request_id = v_req.id AND id <> v_offer.id AND status = 'PENDING';

  RETURN v_contract;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_rental_request(text, uuid, date, date, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.transition_rental_contract(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_rental_offer(text, text, uuid, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.accept_rental_offer(text, uuid, date, date) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_rental_request(text, uuid, date, date, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_rental_contract(text, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_rental_offer(text, text, uuid, numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.accept_rental_offer(text, uuid, date, date) TO service_role;

-- ========== 7. PERFORMANCE INDEXES ==========
CREATE INDEX IF NOT EXISTS items_owner_id_idx ON public.items (owner_id);
CREATE INDEX IF NOT EXISTS items_institution_cat_state_idx ON public.items (institution_id, category, current_state);
CREATE INDEX IF NOT EXISTS requests_requester_id_idx ON public.requests (requester_id);
CREATE INDEX IF NOT EXISTS requests_institution_created_idx ON public.requests (institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS requests_category_created_idx ON public.requests (category, created_at DESC);
CREATE INDEX IF NOT EXISTS contracts_item_id_idx ON public.contracts (item_id);
CREATE INDEX IF NOT EXISTS contracts_borrower_auth_idx ON public.contracts (borrower_auth_id, state);
CREATE INDEX IF NOT EXISTS contracts_owner_auth_idx ON public.contracts (owner_auth_id, state);
CREATE INDEX IF NOT EXISTS offers_request_status_idx ON public.offers (request_id, status);
CREATE INDEX IF NOT EXISTS offers_owner_auth_idx ON public.offers (owner_auth_id);

-- ========== 8. SQL ANALYTICS RPC ==========
CREATE OR REPLACE FUNCTION public.get_platform_analytics(p_institution_id text DEFAULT 'tiet')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_demand jsonb;
  v_active_contracts integer;
  v_total_users integer;
  v_verified_users integer;
  v_items_circulating integer;
  v_ewaste_kg numeric;
  v_savings numeric;
  v_total_items integer;
  v_total_requests integer;
  v_total_contracts integer;
BEGIN
  SELECT COALESCE(jsonb_object_agg(category, cnt), '{}'::jsonb)
  INTO v_demand
  FROM (
    SELECT category, COUNT(*)::integer AS cnt
    FROM public.requests
    WHERE institution_id = p_institution_id
    GROUP BY category
  ) t;

  SELECT COUNT(*)::integer INTO v_active_contracts
  FROM public.contracts
  WHERE institution_id = p_institution_id
    AND state = 'CURRENTLY_RENTED';

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE is_verified)::integer
  INTO v_total_users, v_verified_users
  FROM public.users
  WHERE institution_id = p_institution_id;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE current_state IN ('APPROVED', 'CURRENTLY_RENTED', 'RETURNED'))::integer,
    ROUND(
      COALESCE(
        COUNT(*) FILTER (
          WHERE current_state IN ('APPROVED', 'CURRENTLY_RENTED', 'RETURNED')
            AND category IN ('Electronics', 'Lab Equipment')
        ),
        0
      ) * 1.4,
      1
    )
  INTO v_total_items, v_items_circulating, v_ewaste_kg
  FROM public.items
  WHERE institution_id = p_institution_id;

  SELECT COUNT(*)::integer INTO v_total_requests
  FROM public.requests
  WHERE institution_id = p_institution_id;

  SELECT
    COUNT(*)::integer,
    COALESCE(
      SUM(
        GREATEST(
          0,
          i.replacement_cost - (GREATEST(1, (c.end_date - c.start_date)) * c.agreed_daily_rate)
        )
      ) FILTER (WHERE c.state IN ('CURRENTLY_RENTED', 'RETURNED', 'COMPLETED')),
      0
    )
  INTO v_total_contracts, v_savings
  FROM public.contracts c
  JOIN public.items i ON i.id = c.item_id
  WHERE c.institution_id = p_institution_id;

  RETURN jsonb_build_object(
    'demandByCategory', v_demand,
    'activeContracts', v_active_contracts,
    'verifiedUserRate', CASE WHEN v_total_users > 0 THEN ROUND((v_verified_users::numeric / v_total_users::numeric), 4) ELSE 0 END,
    'estimatedSavingsVsBuying', v_savings,
    'itemsKeptInCirculation', v_items_circulating,
    'estimatedEwasteAvoidedKg', v_ewaste_kg,
    'systemSummary', format('%s user(s) · %s item(s) · %s request(s) · %s contract(s)', v_total_users, v_total_items, v_total_requests, v_total_contracts)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_platform_analytics(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_analytics(text) TO authenticated, service_role;
