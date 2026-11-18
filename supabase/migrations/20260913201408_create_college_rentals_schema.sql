/*
# Create College Rentals database schema

## Purpose
Campus-only reverse marketplace where students post what they need and
verified peers who own matching items respond. Four tables: users, items,
requests, contracts.

## New Tables

1. `users` — student profiles (no auth in v1; single seeded "current user")
   - id (text, PK), name, email (unique), college_id, department,
     academic_year (int), is_verified (bool), trust_score (real)

2. `items` — rental listings owned by students
   - id (text, PK), owner_id (FK → users), title, category (CHECK enum),
     daily_rate, security_deposit, replacement_cost,
     is_rent_to_own_available (bool), current_state (CHECK enum, 6-stage lifecycle)

3. `requests` — reverse-marketplace listings (what students need)
   - id (text, PK), requester_id (FK → users), title, category, description,
     duration_days (int), max_budget_per_day, urgency (CHECK enum),
     created_at (timestamptz), offers_count (int default 0)

4. `contracts` — rental agreements between borrower and owner
   - id (text, PK), item_id (FK → items), borrower_id (FK → users),
     owner_id (FK → users), start_date (date), end_date (date),
     agreed_daily_rate, deposit_amount, state (CHECK enum),
     e_signature_hash (text, nullable)

## Security
- RLS enabled on all 4 tables.
- This is a no-auth demo app (no sign-in screen), so policies use
  TO anon, authenticated with USING (true) / WITH CHECK (true) —
  the data is intentionally shared/public for the demo.
- API route handlers (server-side) use the service role key which
  bypasses RLS; the RLS policies are defense-in-depth.

## Seed Data
- 5 users, 6 items (all 5 categories), 5 requests, 3 contracts
  (in different lifecycle states) — inserted with fixed IDs so the
  UI is populated on first load.
*/

-- ========== USERS ==========
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  college_id text NOT NULL,
  department text NOT NULL,
  academic_year integer NOT NULL,
  is_verified boolean NOT NULL DEFAULT false,
  trust_score real NOT NULL DEFAULT 0
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_users" ON users;
CREATE POLICY "anon_select_users" ON users FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_users" ON users;
CREATE POLICY "anon_insert_users" ON users FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_users" ON users;
CREATE POLICY "anon_update_users" ON users FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_users" ON users;
CREATE POLICY "anon_delete_users" ON users FOR DELETE
  TO anon, authenticated USING (true);

-- ========== ITEMS ==========
CREATE TABLE IF NOT EXISTS items (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('Textbooks','Lab Equipment','Electronics','Furniture','Other')),
  daily_rate numeric NOT NULL DEFAULT 0,
  security_deposit numeric NOT NULL DEFAULT 0,
  replacement_cost numeric NOT NULL DEFAULT 0,
  is_rent_to_own_available boolean NOT NULL DEFAULT false,
  current_state text NOT NULL DEFAULT 'AVAILABLE' CHECK (current_state IN ('AVAILABLE','RENTAL_REQUESTED','APPROVED','CURRENTLY_RENTED','RETURNED','AVAILABLE_AGAIN'))
);

ALTER TABLE items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_items" ON items;
CREATE POLICY "anon_select_items" ON items FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_items" ON items;
CREATE POLICY "anon_insert_items" ON items FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_items" ON items;
CREATE POLICY "anon_update_items" ON items FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_items" ON items;
CREATE POLICY "anon_delete_items" ON items FOR DELETE
  TO anon, authenticated USING (true);

-- ========== REQUESTS ==========
CREATE TABLE IF NOT EXISTS requests (
  id text PRIMARY KEY,
  requester_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('Textbooks','Lab Equipment','Electronics','Furniture','Other')),
  description text NOT NULL DEFAULT '',
  duration_days integer NOT NULL DEFAULT 1,
  max_budget_per_day numeric NOT NULL DEFAULT 0,
  urgency text NOT NULL DEFAULT 'MEDIUM' CHECK (urgency IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  created_at timestamptz NOT NULL DEFAULT now(),
  offers_count integer NOT NULL DEFAULT 0
);

ALTER TABLE requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_requests" ON requests;
CREATE POLICY "anon_select_requests" ON requests FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_requests" ON requests;
CREATE POLICY "anon_insert_requests" ON requests FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_requests" ON requests;
CREATE POLICY "anon_update_requests" ON requests FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_requests" ON requests;
CREATE POLICY "anon_delete_requests" ON requests FOR DELETE
  TO anon, authenticated USING (true);

-- ========== CONTRACTS ==========
CREATE TABLE IF NOT EXISTS contracts (
  id text PRIMARY KEY,
  item_id text NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  borrower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  agreed_daily_rate numeric NOT NULL DEFAULT 0,
  deposit_amount numeric NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'RENTAL_REQUESTED' CHECK (state IN ('AVAILABLE','RENTAL_REQUESTED','APPROVED','CURRENTLY_RENTED','RETURNED','AVAILABLE_AGAIN')),
  e_signature_hash text
);

ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_contracts" ON contracts;
CREATE POLICY "anon_select_contracts" ON contracts FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_contracts" ON contracts;
CREATE POLICY "anon_insert_contracts" ON contracts FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_contracts" ON contracts;
CREATE POLICY "anon_update_contracts" ON contracts FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_contracts" ON contracts;
CREATE POLICY "anon_delete_contracts" ON contracts FOR DELETE
  TO anon, authenticated USING (true);

-- ========== SEED DATA ==========

INSERT INTO users (id, name, email, college_id, department, academic_year, is_verified, trust_score)
VALUES
  ('u1', 'Aksh Mehta', 'aksh.mehta@thapar.edu', 'TIET-3C31-041', 'Computer Science', 3, true, 4.8),
  ('u2', 'Priya Nair', 'priya.nair@thapar.edu', 'TIET-2B14-019', 'Electronics', 2, true, 4.6),
  ('u3', 'Rohan Sethi', 'rohan.sethi@thapar.edu', 'TIET-4M02-007', 'Mechanical', 4, true, 4.9),
  ('u4', 'Simran Kaur', 'simran.kaur@thapar.edu', 'TIET-1C09-088', 'Civil', 1, false, 0),
  ('u5', 'Devraj Malhotra', 'devraj.malhotra@thapar.edu', 'TIET-3E22-052', 'Electrical', 3, true, 4.4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO items (id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state)
VALUES
  ('i1', 'u3', 'Canon EOS 200D DSLR', 'Electronics', 180, 3000, 42000, true, 'AVAILABLE'),
  ('i2', 'u2', 'A1 Engineering Drawing Board', 'Lab Equipment', 40, 500, 2200, false, 'CURRENTLY_RENTED'),
  ('i3', 'u5', 'Casio fx-991ES Plus Calculator', 'Electronics', 15, 200, 950, true, 'AVAILABLE'),
  ('i4', 'u3', 'Chemistry Lab Coat (M)', 'Lab Equipment', 20, 150, 600, false, 'RENTAL_REQUESTED'),
  ('i5', 'u2', 'Thomas'' Calculus, 14th Ed.', 'Textbooks', 10, 100, 850, true, 'AVAILABLE'),
  ('i6', 'u5', 'Study Table Lamp + Chair Set', 'Furniture', 25, 400, 3200, false, 'RETURNED')
ON CONFLICT (id) DO NOTHING;

INSERT INTO requests (id, requester_id, title, category, description, duration_days, max_budget_per_day, urgency, created_at, offers_count)
VALUES
  ('r1', 'u4', 'Need a DSLR for photography club shoot', 'Electronics', 'Covering the annual cultural fest for 3 days, need a camera with a decent zoom lens.', 3, 200, 'HIGH', '2026-09-02T10:15:00Z', 2),
  ('r2', 'u1', 'Drafting board for CAD submission', 'Lab Equipment', 'Semester-end drafting submission due Friday, need a full A1 board.', 4, 50, 'CRITICAL', '2026-09-03T08:40:00Z', 1),
  ('r3', 'u2', 'Scientific calculator for exam', 'Electronics', 'Lost mine before the mid-sem, just need it for one exam day.', 1, 20, 'CRITICAL', '2026-09-04T06:05:00Z', 0),
  ('r4', 'u5', 'Reference textbook, Thermodynamics', 'Textbooks', 'Need it for two weeks to finish assignment problems.', 14, 8, 'LOW', '2026-09-01T14:20:00Z', 3),
  ('r5', 'u4', 'Desk chair for hostel room', 'Furniture', 'Just moved in, need something for the rest of the semester.', 90, 15, 'MEDIUM', '2026-08-29T11:00:00Z', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO contracts (id, item_id, borrower_id, owner_id, start_date, end_date, agreed_daily_rate, deposit_amount, state, e_signature_hash)
VALUES
  ('c1', 'i2', 'u1', 'u2', '2026-09-01', '2026-09-06', 40, 500, 'CURRENTLY_RENTED', '0x9f3a...c21'),
  ('c2', 'i4', 'u1', 'u3', '2026-09-05', '2026-09-08', 20, 150, 'RENTAL_REQUESTED', NULL),
  ('c3', 'i6', 'u1', 'u5', '2026-08-20', '2026-08-27', 25, 400, 'RETURNED', '0x4b1e...908')
ON CONFLICT (id) DO NOTHING;