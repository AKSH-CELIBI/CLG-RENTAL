/*
# Secure public data access and make rental mutations atomic

1. Purpose
- Keep the no-login marketplace publicly readable while preventing callers from writing directly to the Supabase Data API.
- Move rental creation and contract advancement into database transactions so concurrent requests cannot reserve one item twice or leave contract and item states out of sync.

2. Modified tables
- `users`: anonymous and authenticated roles keep SELECT access; direct INSERT, UPDATE, and DELETE are removed.
- `items`: anonymous and authenticated roles keep SELECT access; direct INSERT, UPDATE, and DELETE are removed.
- `requests`: anonymous and authenticated roles keep SELECT access; direct INSERT, UPDATE, and DELETE are removed.
- `contracts`: anonymous and authenticated roles keep SELECT access; direct INSERT, UPDATE, and DELETE are removed.

3. New functions
- `create_rental_request(text, text, date, date)`: locks and checks the item, inserts a request, and changes the item state in one transaction.
- `advance_rental_contract(text)`: locks a contract, validates the next lifecycle stage, updates the contract and item together, and returns the updated contract.

4. Security
- Revoke direct write grants from `anon` and `authenticated` on all public tables.
- Grant the server role the permissions required by the protected API routes.
- Revoke public RPC execution and grant these mutation functions only to `service_role`.
- Functions use a fixed `search_path` and do not accept caller-supplied owner or price values.

5. Important notes
- This migration preserves all existing rows and keeps public reads working.
- The application still has no sign-in system, so its own API mutation routes remain publicly callable until authentication is added.
*/

REVOKE INSERT, UPDATE, DELETE ON users, items, requests, contracts FROM anon, authenticated;
GRANT SELECT ON users, items, requests, contracts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, items, requests, contracts TO service_role;

CREATE OR REPLACE FUNCTION public.create_rental_request(
  p_item_id text,
  p_borrower_id text,
  p_start_date date,
  p_end_date date
)
RETURNS public.contracts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item public.items%ROWTYPE;
  v_contract public.contracts%ROWTYPE;
BEGIN
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date <= p_start_date THEN
    RAISE EXCEPTION 'Invalid rental dates';
  END IF;

  SELECT * INTO v_item
  FROM public.items
  WHERE id = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;

  IF v_item.current_state NOT IN ('AVAILABLE', 'AVAILABLE_AGAIN') THEN
    RAISE EXCEPTION 'Item is not open for new requests';
  END IF;

  INSERT INTO public.contracts (
    id, item_id, borrower_id, owner_id, start_date, end_date,
    agreed_daily_rate, deposit_amount, state, e_signature_hash
  )
  VALUES (
    'c' || extract(epoch FROM clock_timestamp())::bigint || floor(random() * 1000000)::bigint,
    v_item.id, p_borrower_id, v_item.owner_id, p_start_date, p_end_date,
    v_item.daily_rate, v_item.security_deposit, 'RENTAL_REQUESTED', NULL
  )
  RETURNING * INTO v_contract;

  UPDATE public.items
  SET current_state = 'RENTAL_REQUESTED'
  WHERE id = v_item.id;

  RETURN v_contract;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_rental_contract(p_contract_id text)
RETURNS public.contracts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contract public.contracts%ROWTYPE;
  v_next_state text;
BEGIN
  SELECT * INTO v_contract
  FROM public.contracts
  WHERE id = p_contract_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found';
  END IF;

  v_next_state := CASE v_contract.state
    WHEN 'AVAILABLE' THEN 'RENTAL_REQUESTED'
    WHEN 'RENTAL_REQUESTED' THEN 'APPROVED'
    WHEN 'APPROVED' THEN 'CURRENTLY_RENTED'
    WHEN 'CURRENTLY_RENTED' THEN 'RETURNED'
    WHEN 'RETURNED' THEN 'AVAILABLE_AGAIN'
    ELSE NULL
  END;

  IF v_next_state IS NULL THEN
    RAISE EXCEPTION 'Contract is already at its final stage or has an invalid state';
  END IF;

  UPDATE public.contracts
  SET state = v_next_state
  WHERE id = v_contract.id
  RETURNING * INTO v_contract;

  UPDATE public.items
  SET current_state = v_next_state
  WHERE id = v_contract.item_id;

  RETURN v_contract;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_rental_request(text, text, date, date) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.advance_rental_contract(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_rental_request(text, text, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.advance_rental_contract(text) TO service_role;