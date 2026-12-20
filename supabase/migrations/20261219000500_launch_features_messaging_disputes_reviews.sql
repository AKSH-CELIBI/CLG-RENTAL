/*
# Phase 5 Migration 11: Messaging (Realtime), Return Confirmation notes, Disputes + Admin role, Notifications, Reviews

## Purpose
1. Add `role` ('STUDENT' | 'ADMIN') on `public.users` (server/SQL-managed only) and `return_condition_notes`, `owner_confirmed_at` on `public.contracts`.
2. Add `public.contract_messages` with participant-only RLS and Realtime publication.
3. Add `public.disputes` and atomic `open_contract_dispute` / `resolve_contract_dispute` RPCs.
4. Add `public.notifications` with recipient-only RLS and Realtime publication.
5. Add `public.reviews` and atomic `submit_contract_review` RPC (updates `users.trust_score`).

## Rollback notes
- Drop functions `open_contract_dispute`, `resolve_contract_dispute`, `submit_contract_review`, `is_admin_user`.
- Drop tables `public.reviews`, `public.notifications`, `public.disputes`, `public.contract_messages`.
- Drop added columns (`role` on `users`; `return_condition_notes`, `owner_confirmed_at` on `contracts`).
*/

-- ========== 1. USER ROLE & CONTRACT RETURN CONFIRMATION COLUMNS ==========
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'STUDENT';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_role_valid') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_role_valid CHECK (role IN ('STUDENT', 'ADMIN'));
  END IF;
END $$;

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS return_condition_notes text,
  ADD COLUMN IF NOT EXISTS owner_confirmed_at timestamptz;

CREATE OR REPLACE FUNCTION public.is_admin_user(p_auth_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE auth_user_id = p_auth_id AND role = 'ADMIN'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_user(uuid) TO authenticated, service_role;

-- Update transition_rental_contract to record owner_confirmed_at & optional return condition notes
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
  v_confirmed_at timestamptz;
  v_return_notes text;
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
  v_confirmed_at := v_contract.owner_confirmed_at;
  v_return_notes := v_contract.return_condition_notes;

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
      v_confirmed_at := now();
      v_return_notes := COALESCE(NULLIF(trim(p_reason), ''), 'Condition verified by owner');

    ELSE
      RAISE EXCEPTION 'Unsupported contract action' USING ERRCODE = '22023';
  END CASE;

  UPDATE public.contracts
  SET
    state = v_next_contract_state,
    e_signature_hash = v_sig,
    rejected_reason = CASE WHEN p_action IN ('REJECT', 'CANCEL') THEN COALESCE(NULLIF(trim(p_reason), ''), rejected_reason) ELSE rejected_reason END,
    return_condition_notes = v_return_notes,
    owner_confirmed_at = v_confirmed_at,
    updated_at = now()
  WHERE id = v_contract.id
  RETURNING * INTO v_contract;

  UPDATE public.items
  SET current_state = v_next_item_state
  WHERE id = v_contract.item_id;

  RETURN v_contract;
END;
$$;

-- ========== 2. IN-APP MESSAGING (REALTIME) ==========
CREATE TABLE IF NOT EXISTS public.contract_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id text NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  sender_auth_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contract_messages_contract_created_idx
  ON public.contract_messages (contract_id, created_at ASC);

ALTER TABLE public.contract_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contract_messages FROM PUBLIC, anon;
GRANT SELECT ON public.contract_messages TO authenticated;
GRANT SELECT, INSERT ON public.contract_messages TO service_role;

DROP POLICY IF EXISTS "contract_messages_select_participants" ON public.contract_messages;
CREATE POLICY "contract_messages_select_participants" ON public.contract_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.contracts c
      WHERE c.id = contract_messages.contract_id
        AND ((select auth.uid()) = c.borrower_auth_id OR (select auth.uid()) = c.owner_auth_id)
    )
  );

-- ========== 3. DISPUTES & ADMIN RESOLUTION ==========
CREATE TABLE IF NOT EXISTS public.disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id text NOT NULL REFERENCES public.contracts(id) ON DELETE RESTRICT,
  institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  reporter_auth_id uuid NOT NULL REFERENCES auth.users(id),
  reporter_id text NOT NULL REFERENCES public.users(id),
  category text NOT NULL CHECK (category IN ('DAMAGE', 'NO_SHOW', 'LATE_RETURN', 'WRONG_ITEM', 'PAYMENT', 'OTHER')),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 10 AND 1500),
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'UNDER_REVIEW', 'RESOLVED_OWNER', 'RESOLVED_BORROWER', 'DISMISSED')),
  resolution_notes text,
  resolved_by_auth_id uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS disputes_status_created_idx ON public.disputes (status, created_at DESC);
CREATE INDEX IF NOT EXISTS disputes_contract_idx ON public.disputes (contract_id);

ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.disputes FROM PUBLIC, anon;
GRANT SELECT ON public.disputes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.disputes TO service_role;

DROP POLICY IF EXISTS "disputes_select_participants_or_admin" ON public.disputes;
CREATE POLICY "disputes_select_participants_or_admin" ON public.disputes
  FOR SELECT TO authenticated
  USING (
    public.is_admin_user((select auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.contracts c
      WHERE c.id = disputes.contract_id
        AND ((select auth.uid()) = c.borrower_auth_id OR (select auth.uid()) = c.owner_auth_id)
    )
  );

CREATE OR REPLACE FUNCTION public.open_contract_dispute(
  p_contract_id text,
  p_reporter_auth_id uuid,
  p_category text,
  p_description text
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reporter public.users%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
  v_dispute public.disputes%ROWTYPE;
BEGIN
  IF p_reporter_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_reporter FROM public.users WHERE auth_user_id = p_reporter_auth_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student profile required' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_contract FROM public.contracts WHERE id = p_contract_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_reporter_auth_id <> v_contract.borrower_auth_id AND p_reporter_auth_id <> v_contract.owner_auth_id THEN
    RAISE EXCEPTION 'Only contract participants can report a problem' USING ERRCODE = '42501';
  END IF;

  IF v_contract.state NOT IN ('APPROVED', 'CURRENTLY_RENTED', 'RETURNED') THEN
    RAISE EXCEPTION 'Disputes can only be opened on approved, active, or returned contracts' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.disputes (
    contract_id, institution_id, reporter_auth_id, reporter_id, category, description
  )
  VALUES (
    v_contract.id, v_contract.institution_id, p_reporter_auth_id, v_reporter.id, p_category, trim(p_description)
  )
  RETURNING * INTO v_dispute;

  UPDATE public.contracts
  SET state = 'DISPUTED', updated_at = now()
  WHERE id = v_contract.id;

  RETURN v_dispute;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_contract_dispute(
  p_dispute_id uuid,
  p_admin_auth_id uuid,
  p_resolution_status text,
  p_resolution_notes text
)
RETURNS public.disputes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dispute public.disputes%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
BEGIN
  IF NOT public.is_admin_user(p_admin_auth_id) THEN
    RAISE EXCEPTION 'Admin privileges required' USING ERRCODE = '42501';
  END IF;

  IF p_resolution_status NOT IN ('RESOLVED_OWNER', 'RESOLVED_BORROWER', 'DISMISSED') THEN
    RAISE EXCEPTION 'Invalid dispute resolution status' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_dispute FROM public.disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_dispute.status NOT IN ('OPEN', 'UNDER_REVIEW') THEN
    RAISE EXCEPTION 'Dispute is already resolved' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.disputes
  SET
    status = p_resolution_status,
    resolution_notes = trim(p_resolution_notes),
    resolved_by_auth_id = p_admin_auth_id,
    resolved_at = now()
  WHERE id = v_dispute.id
  RETURNING * INTO v_dispute;

  SELECT * INTO v_contract FROM public.contracts WHERE id = v_dispute.contract_id FOR UPDATE;

  IF NOT EXISTS (
    SELECT 1 FROM public.disputes
    WHERE contract_id = v_dispute.contract_id
      AND status IN ('OPEN', 'UNDER_REVIEW')
      AND id <> v_dispute.id
  ) THEN
    UPDATE public.contracts
    SET state = 'COMPLETED', updated_at = now()
    WHERE id = v_contract.id;

    UPDATE public.items
    SET current_state = 'AVAILABLE_AGAIN'
    WHERE id = v_contract.item_id;
  END IF;

  RETURN v_dispute;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.open_contract_dispute(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolve_contract_dispute(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_contract_dispute(text, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_contract_dispute(uuid, uuid, text, text) TO service_role;

-- ========== 4. NOTIFICATIONS ==========
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_auth_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  type text NOT NULL CHECK (type IN ('OFFER_RECEIVED', 'CONTRACT_UPDATE', 'NEW_MESSAGE', 'DISPUTE_UPDATE', 'REVIEW_RECEIVED')),
  title text NOT NULL,
  body text NOT NULL,
  link text NOT NULL DEFAULT '/rentals',
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
  ON public.notifications (recipient_auth_id, is_read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notifications FROM PUBLIC, anon;
GRANT SELECT, UPDATE (is_read) ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notifications TO service_role;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = recipient_auth_id);

DROP POLICY IF EXISTS "notifications_update_own_read" ON public.notifications;
CREATE POLICY "notifications_update_own_read" ON public.notifications
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = recipient_auth_id)
  WITH CHECK ((select auth.uid()) = recipient_auth_id);

-- ========== 5. BASIC REVIEWS ==========
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id text NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  reviewer_auth_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reviewer_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reviewee_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reviews_no_self_review CHECK (reviewer_id <> reviewee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS reviews_contract_reviewer_uidx
  ON public.reviews (contract_id, reviewer_auth_id);

CREATE INDEX IF NOT EXISTS reviews_reviewee_idx ON public.reviews (reviewee_id);

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviews FROM PUBLIC, anon;
GRANT SELECT ON public.reviews TO authenticated;
GRANT SELECT, INSERT ON public.reviews TO service_role;

DROP POLICY IF EXISTS "reviews_select_authenticated" ON public.reviews;
CREATE POLICY "reviews_select_authenticated" ON public.reviews
  FOR SELECT TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.submit_contract_review(
  p_contract_id text,
  p_reviewer_auth_id uuid,
  p_rating integer,
  p_comment text DEFAULT ''
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_reviewer_id text;
  v_reviewee_id text;
  v_review public.reviews%ROWTYPE;
  v_avg_score real;
BEGIN
  IF p_reviewer_auth_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  IF p_rating NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_contract FROM public.contracts WHERE id = p_contract_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_contract.state <> 'COMPLETED' THEN
    RAISE EXCEPTION 'Reviews can only be submitted after rental completion' USING ERRCODE = 'P0001';
  END IF;

  IF p_reviewer_auth_id = v_contract.borrower_auth_id THEN
    v_reviewer_id := v_contract.borrower_id;
    v_reviewee_id := v_contract.owner_id;
  ELSIF p_reviewer_auth_id = v_contract.owner_auth_id THEN
    v_reviewer_id := v_contract.owner_id;
    v_reviewee_id := v_contract.borrower_id;
  ELSE
    RAISE EXCEPTION 'Only contract participants can submit a review' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.reviews (contract_id, reviewer_auth_id, reviewer_id, reviewee_id, rating, comment)
  VALUES (v_contract.id, p_reviewer_auth_id, v_reviewer_id, v_reviewee_id, p_rating, COALESCE(trim(p_comment), ''))
  RETURNING * INTO v_review;

  SELECT ROUND(AVG(rating)::numeric, 2)::real INTO v_avg_score
  FROM public.reviews
  WHERE reviewee_id = v_reviewee_id;

  UPDATE public.users
  SET trust_score = COALESCE(v_avg_score, 0)
  WHERE id = v_reviewee_id;

  RETURN v_review;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.submit_contract_review(text, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_contract_review(text, uuid, integer, text) TO service_role;

-- ========== 6. REALTIME PUBLICATION ==========
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.contract_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
