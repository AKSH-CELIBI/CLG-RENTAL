/*
# Phase 4 Migration 10: Payments, immutable integer-paise ledger, and webhook idempotency

## Purpose
1. Add `payment_status` to `public.contracts` (defaults to `UNPAID`).
2. Add `public.payment_orders` with integer paise (`bigint`) amounts, 20% platform commission on rental fee (0% on deposit), and idempotency keys.
3. Add append-only `public.payment_ledger_entries` (enforced via `BEFORE UPDATE OR DELETE` trigger) in integer paise.
4. Add `public.payment_webhook_events` to prevent duplicate/replayed webhook processing.
5. Add atomic RPCs `record_payment_capture` and `record_payment_refund` (service_role only).

## Rollback notes
- Drop functions `record_payment_capture`, `record_payment_refund`, `prevent_ledger_mutation`.
- Drop tables `public.payment_webhook_events`, `public.payment_ledger_entries`, `public.payment_orders`.
- Drop `payment_status` column from `public.contracts`.
*/

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'UNPAID';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_payment_status_valid') THEN
    ALTER TABLE public.contracts
      ADD CONSTRAINT contracts_payment_status_valid
      CHECK (payment_status IN ('UNPAID', 'DIRECT_UPI_PENDING', 'DIRECT_UPI_CONFIRMED', 'ESCROW_CAPTURED', 'SETTLED', 'REFUNDED'));
  END IF;
END $$;

-- ========== PAYMENT ORDERS ==========
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id text NOT NULL REFERENCES public.contracts(id) ON DELETE RESTRICT,
  institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  borrower_auth_id uuid NOT NULL REFERENCES auth.users(id),
  owner_auth_id uuid NOT NULL REFERENCES auth.users(id),
  provider text NOT NULL CHECK (provider IN ('razorpay', 'direct_upi')),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  idempotency_key text NOT NULL,
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  rental_fee_paise bigint NOT NULL CHECK (rental_fee_paise >= 0),
  deposit_paise bigint NOT NULL CHECK (deposit_paise >= 0),
  platform_fee_paise bigint NOT NULL CHECK (platform_fee_paise >= 0),
  owner_payout_paise bigint NOT NULL CHECK (owner_payout_paise >= 0),
  total_payable_paise bigint NOT NULL CHECK (total_payable_paise = rental_fee_paise + deposit_paise),
  status text NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PENDING', 'CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED', 'REVERSED')),
  checkout_url text,
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_orders_split_sum_valid CHECK (platform_fee_paise + owner_payout_paise = rental_fee_paise)
);

CREATE UNIQUE INDEX IF NOT EXISTS payment_orders_contract_idem_uidx
  ON public.payment_orders (contract_id, idempotency_key);

CREATE INDEX IF NOT EXISTS payment_orders_status_created_idx
  ON public.payment_orders (status, created_at);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.payment_orders FROM PUBLIC, anon;
GRANT SELECT ON public.payment_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.payment_orders TO service_role;

DROP POLICY IF EXISTS "payment_orders_select_participants" ON public.payment_orders;
CREATE POLICY "payment_orders_select_participants" ON public.payment_orders
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = borrower_auth_id OR (select auth.uid()) = owner_auth_id);

-- ========== IMMUTABLE INTEGER-PAISE LEDGER ==========
CREATE TABLE IF NOT EXISTS public.payment_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.payment_orders(id) ON DELETE RESTRICT,
  contract_id text NOT NULL REFERENCES public.contracts(id) ON DELETE RESTRICT,
  institution_id text NOT NULL DEFAULT 'tiet' REFERENCES public.colleges(id),
  entry_type text NOT NULL CHECK (
    entry_type IN (
      'BORROWER_CHARGE',
      'PLATFORM_COMMISSION',
      'OWNER_PAYABLE',
      'DEPOSIT_HELD',
      'DEPOSIT_REFUND',
      'RENTAL_REFUND',
      'COMMISSION_REVERSAL',
      'DISPUTE_HOLD',
      'RECONCILIATION_ADJUSTMENT'
    )
  ),
  direction text NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  provider_ref text,
  idempotency_key text NOT NULL UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_ledger_order_idx ON public.payment_ledger_entries (order_id, created_at);
CREATE INDEX IF NOT EXISTS payment_ledger_contract_idx ON public.payment_ledger_entries (contract_id, created_at);

ALTER TABLE public.payment_ledger_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_ledger_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.payment_ledger_entries TO service_role;

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payment_ledger_entries is append-only; updates and deletes are forbidden' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_ledger_mutation ON public.payment_ledger_entries;
CREATE TRIGGER trg_prevent_ledger_mutation
  BEFORE UPDATE OR DELETE ON public.payment_ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

-- ========== WEBHOOK IDEMPOTENCY EVENTS ==========
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  signature_valid boolean NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.payment_webhook_events TO service_role;

-- ========== ATOMIC CAPTURE & REFUND LEDGER RPCs ==========
CREATE OR REPLACE FUNCTION public.record_payment_capture(
  p_order_id uuid,
  p_provider_payment_id text
)
RETURNS public.payment_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status = 'CAPTURED' THEN
    RETURN v_order;
  END IF;

  UPDATE public.payment_orders
  SET
    status = 'CAPTURED',
    provider_payment_id = COALESCE(p_provider_payment_id, provider_payment_id),
    reconciled_at = now(),
    updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  UPDATE public.contracts
  SET payment_status = 'ESCROW_CAPTURED', updated_at = now()
  WHERE id = v_order.contract_id;

  IF v_order.total_payable_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'BORROWER_CHARGE', 'DEBIT',
      v_order.total_payable_paise, p_provider_payment_id, 'cap-charge-' || v_order.id::text
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF v_order.platform_fee_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'PLATFORM_COMMISSION', 'CREDIT',
      v_order.platform_fee_paise, p_provider_payment_id, 'cap-fee-' || v_order.id::text
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF v_order.owner_payout_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'OWNER_PAYABLE', 'CREDIT',
      v_order.owner_payout_paise, p_provider_payment_id, 'cap-owner-' || v_order.id::text
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF v_order.deposit_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'DEPOSIT_HELD', 'CREDIT',
      v_order.deposit_paise, p_provider_payment_id, 'cap-deposit-' || v_order.id::text
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_payment_refund(
  p_order_id uuid,
  p_refund_rental_paise bigint,
  p_refund_deposit_paise bigint,
  p_commission_reversal_paise bigint,
  p_provider_refund_id text,
  p_idempotency_key text
)
RETURNS public.payment_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_next_status text;
BEGIN
  SELECT * INTO v_order
  FROM public.payment_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.status NOT IN ('CAPTURED', 'PARTIALLY_REFUNDED') THEN
    RAISE EXCEPTION 'Order is not eligible for refund' USING ERRCODE = 'P0001';
  END IF;

  v_next_status := CASE
    WHEN p_refund_rental_paise >= v_order.rental_fee_paise AND p_refund_deposit_paise >= v_order.deposit_paise THEN 'REFUNDED'
    ELSE 'PARTIALLY_REFUNDED'
  END;

  UPDATE public.payment_orders
  SET status = v_next_status, reconciled_at = now(), updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  UPDATE public.contracts
  SET payment_status = CASE WHEN v_next_status = 'REFUNDED' THEN 'REFUNDED' ELSE 'SETTLED' END,
      updated_at = now()
  WHERE id = v_order.contract_id;

  IF p_refund_deposit_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'DEPOSIT_REFUND', 'DEBIT',
      p_refund_deposit_paise, p_provider_refund_id, 'ref-dep-' || p_idempotency_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF p_refund_rental_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'RENTAL_REFUND', 'DEBIT',
      p_refund_rental_paise, p_provider_refund_id, 'ref-rent-' || p_idempotency_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  IF p_commission_reversal_paise > 0 THEN
    INSERT INTO public.payment_ledger_entries (
      order_id, contract_id, institution_id, entry_type, direction, amount_paise, provider_ref, idempotency_key
    )
    VALUES (
      v_order.id, v_order.contract_id, v_order.institution_id, 'COMMISSION_REVERSAL', 'DEBIT',
      p_commission_reversal_paise, p_provider_refund_id, 'ref-comm-' || p_idempotency_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  RETURN v_order;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_payment_capture(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_payment_refund(uuid, bigint, bigint, bigint, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_payment_capture(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_payment_refund(uuid, bigint, bigint, bigint, text, text) TO service_role;
