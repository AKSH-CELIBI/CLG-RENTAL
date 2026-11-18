-- Remove seeded demo records from existing installations and keep production data
-- free of fixture data. IDs listed here are the fixed IDs from the seed migrations.
BEGIN;

DELETE FROM public.contracts WHERE id IN ('c1','c2','c3','c4','c5','c6','c7','c8','c9','c10');
DELETE FROM public.requests WHERE id IN ('r1','r2','r3','r4','r5','r6','r7','r8','r9','r10','r11','r12','r13','r14','r15','r16','r17','r18','r19','r20');
DELETE FROM public.items WHERE id IN ('i1','i2','i3','i4','i5','i6','i7','i8','i9','i10','i11','i12','i13','i14','i15','i16','i17','i18','i19','i20','i21','i22','i23','i24','i25');
DELETE FROM public.users
WHERE id IN ('u1','u2','u3','u4','u5','u6','u7','u8','u9','u10','u11','u12','u13','u14','u15','u16','u17','u18','u19','u20')
  AND email IN (
    'aksh.mehta@thapar.edu','priya.nair@thapar.edu','rohan.sethi@thapar.edu','simran.kaur@thapar.edu','devraj.malhotra@thapar.edu',
    'arjun.reddy@thapar.edu','sneha.patel@thapar.edu','karan.singh@thapar.edu','ananya.gupta@thapar.edu','vikram.jain@thapar.edu',
    'ishita.sharma@thapar.edu','aditya.verma@thapar.edu','pooja.desai@thapar.edu','rahul.nair@thapar.edu','megha.iyer@thapar.edu',
    'sahil.khanna@thapar.edu','riya.bhat@thapar.edu','dhruv.kapoor@thapar.edu','tanvi.rao@thapar.edu','yash.aggarwal@thapar.edu'
  );

-- Add timestamps for stable newest-first inventory pagination and index high traffic reads.
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Keep high traffic lookups index-backed. These indexes are safe to apply repeatedly.
CREATE INDEX IF NOT EXISTS users_public_name_id_idx ON public.users (name, id);
CREATE INDEX IF NOT EXISTS requests_created_at_id_idx ON public.requests (created_at DESC, id);
CREATE INDEX IF NOT EXISTS requests_category_created_at_idx ON public.requests (category, created_at DESC);
CREATE INDEX IF NOT EXISTS items_category_state_idx ON public.items (category, current_state);
CREATE INDEX IF NOT EXISTS items_created_at_id_idx ON public.items (created_at DESC, id);
CREATE INDEX IF NOT EXISTS items_category_created_at_idx ON public.items (category, created_at DESC);
CREATE INDEX IF NOT EXISTS items_owner_id_idx ON public.items (owner_id);
CREATE INDEX IF NOT EXISTS contracts_borrower_start_date_idx ON public.contracts (borrower_id, start_date DESC);
CREATE INDEX IF NOT EXISTS contracts_owner_start_date_idx ON public.contracts (owner_id, start_date DESC);

-- Use opaque public UUIDs in API responses; keep roll numbers as internal foreign keys.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS public_id uuid DEFAULT gen_random_uuid();
UPDATE public.users u
SET public_id = COALESCE(
  (SELECT sp.user_id FROM public.student_profiles sp WHERE sp.roll_number = u.id),
  gen_random_uuid()
)
WHERE u.public_id IS NULL;
ALTER TABLE public.users ALTER COLUMN public_id SET DEFAULT gen_random_uuid();
ALTER TABLE public.users ALTER COLUMN public_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_public_id_uidx ON public.users (public_id);

CREATE OR REPLACE FUNCTION public.sync_users_public_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  linked_user uuid;
BEGIN
  SELECT user_id INTO linked_user
  FROM public.student_profiles
  WHERE roll_number = NEW.id;
  IF linked_user IS NOT NULL THEN
    NEW.public_id := linked_user;
  ELSIF NEW.public_id IS NULL THEN
    NEW.public_id := gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS users_sync_public_id ON public.users;
CREATE TRIGGER users_sync_public_id
BEFORE INSERT OR UPDATE OF id, public_id ON public.users
FOR EACH ROW EXECUTE FUNCTION public.sync_users_public_id();

DROP POLICY IF EXISTS "anon_select_items" ON public.items;
DROP POLICY IF EXISTS "anon_select_requests" ON public.requests;
DROP POLICY IF EXISTS "anon_select_contracts" ON public.contracts;
REVOKE SELECT ON TABLE public.items, public.requests, public.contracts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.items, public.requests, public.contracts TO service_role;

-- Student contact and identity data belongs in the private student_profiles table.
-- Application server endpoints expose only the minimal public profile fields needed by the UI.
DROP POLICY IF EXISTS "anon_select_users" ON public.users;
REVOKE SELECT ON TABLE public.users FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO service_role;


CREATE OR REPLACE FUNCTION public.get_marketplace_analytics()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH user_stats AS (
    SELECT count(*) AS total, count(*) FILTER (WHERE is_verified) AS verified
    FROM public.users
  ),
  item_stats AS (
    SELECT
      count(*) AS total,
      count(*) FILTER (WHERE current_state <> 'AVAILABLE') AS circulating,
      count(*) FILTER (WHERE current_state <> 'AVAILABLE' AND category IN ('Electronics', 'Lab Equipment')) AS electronics_circulating
    FROM public.items
  ),
  request_stats AS (
    SELECT category, count(*) AS total
    FROM public.requests
    GROUP BY category
  ),
  contract_stats AS (
    SELECT
      count(*) AS total,
      count(*) FILTER (WHERE c.state = 'CURRENTLY_RENTED') AS active,
      COALESCE(sum(GREATEST(0::numeric, i.replacement_cost - (GREATEST(1, c.end_date - c.start_date)::numeric * c.agreed_daily_rate) - c.deposit_amount)), 0) AS estimated_savings
    FROM public.contracts c
    JOIN public.items i ON i.id = c.item_id
  )
  SELECT jsonb_build_object(
    'demandByCategory', COALESCE((SELECT jsonb_object_agg(category, total) FROM request_stats), '{}'::jsonb),
    'activeContracts', contract_stats.active,
    'verifiedUserRate', CASE WHEN user_stats.total = 0 THEN 0 ELSE user_stats.verified::numeric / user_stats.total END,
    'estimatedSavingsVsBuying', contract_stats.estimated_savings,
    'itemsKeptInCirculation', item_stats.circulating,
    'estimatedEwasteAvoidedKg', round(item_stats.electronics_circulating * 1.4, 1),
    'systemSummary', user_stats.total || ' user(s) · ' || item_stats.total || ' item(s) · ' ||
      (SELECT count(*) FROM public.requests) || ' request(s) · ' || contract_stats.total || ' contract(s)'
  )
  FROM user_stats, item_stats, contract_stats;
$function$;

REVOKE ALL ON FUNCTION public.get_marketplace_analytics() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_marketplace_analytics() TO service_role;

COMMIT;
