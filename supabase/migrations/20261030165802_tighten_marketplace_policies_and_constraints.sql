/*
# Tighten marketplace write policies and data constraints

1. Purpose
- Make the read-only public marketplace explicit at the row-policy level.
- Add database checks for prices, durations, ratings, quantities, and rental dates.

2. Modified tables
- `users`: keeps public SELECT; removes anonymous/authenticated write policies; validates academic year and trust score.
- `items`: keeps public SELECT; removes anonymous/authenticated write policies; validates non-negative monetary values.
- `requests`: keeps public SELECT; removes anonymous/authenticated write policies; validates duration, budget, and offer count.
- `contracts`: keeps public SELECT; removes anonymous/authenticated write policies; validates rental dates and non-negative monetary values.

3. Security changes
- Remove direct INSERT, UPDATE, and DELETE policies for `anon` and `authenticated` from all marketplace tables.
- Protected server-side functions remain the only application write path for rental mutations.
- Existing read policies and read grants remain unchanged so the no-login frontend can display the marketplace.

4. Data safety
- No rows, columns, or tables are deleted.
- Constraints are added only when absent and are compatible with the existing seeded data.
*/

DROP POLICY IF EXISTS "anon_insert_users" ON users;
DROP POLICY IF EXISTS "anon_update_users" ON users;
DROP POLICY IF EXISTS "anon_delete_users" ON users;
DROP POLICY IF EXISTS "anon_insert_items" ON items;
DROP POLICY IF EXISTS "anon_update_items" ON items;
DROP POLICY IF EXISTS "anon_delete_items" ON items;
DROP POLICY IF EXISTS "anon_insert_requests" ON requests;
DROP POLICY IF EXISTS "anon_update_requests" ON requests;
DROP POLICY IF EXISTS "anon_delete_requests" ON requests;
DROP POLICY IF EXISTS "anon_insert_contracts" ON contracts;
DROP POLICY IF EXISTS "anon_update_contracts" ON contracts;
DROP POLICY IF EXISTS "anon_delete_contracts" ON contracts;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_academic_year_valid') THEN
    ALTER TABLE users ADD CONSTRAINT users_academic_year_valid CHECK (academic_year BETWEEN 1 AND 8);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_trust_score_valid') THEN
    ALTER TABLE users ADD CONSTRAINT users_trust_score_valid CHECK (trust_score BETWEEN 0 AND 5);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_daily_rate_valid') THEN
    ALTER TABLE items ADD CONSTRAINT items_daily_rate_valid CHECK (daily_rate >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_security_deposit_valid') THEN
    ALTER TABLE items ADD CONSTRAINT items_security_deposit_valid CHECK (security_deposit >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'items_replacement_cost_valid') THEN
    ALTER TABLE items ADD CONSTRAINT items_replacement_cost_valid CHECK (replacement_cost >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'requests_duration_valid') THEN
    ALTER TABLE requests ADD CONSTRAINT requests_duration_valid CHECK (duration_days BETWEEN 1 AND 365);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'requests_budget_valid') THEN
    ALTER TABLE requests ADD CONSTRAINT requests_budget_valid CHECK (max_budget_per_day >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'requests_offers_count_valid') THEN
    ALTER TABLE requests ADD CONSTRAINT requests_offers_count_valid CHECK (offers_count >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_dates_valid') THEN
    ALTER TABLE contracts ADD CONSTRAINT contracts_dates_valid CHECK (end_date > start_date);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_daily_rate_valid') THEN
    ALTER TABLE contracts ADD CONSTRAINT contracts_daily_rate_valid CHECK (agreed_daily_rate >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contracts_deposit_valid') THEN
    ALTER TABLE contracts ADD CONSTRAINT contracts_deposit_valid CHECK (deposit_amount >= 0);
  END IF;
END $$;