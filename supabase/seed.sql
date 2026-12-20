-- Local/staging development seed data ONLY (never run in production migrations).
-- Executed automatically by `supabase db reset` when configured in supabase/config.toml.

INSERT INTO public.users (id, institution_id, roll_number, name, email, college_id, department, academic_year, is_verified, trust_score)
VALUES
  ('u1', 'tiet', '102203041', 'Aksh Mehta', 'aksh.mehta@thapar.edu', 'TIET-3C31-041', 'Computer Science', 3, true, 4.8),
  ('u2', 'tiet', '102304019', 'Priya Nair', 'priya.nair@thapar.edu', 'TIET-2B14-019', 'Electronics', 2, true, 4.6),
  ('u3', 'tiet', '102108007', 'Rohan Sethi', 'rohan.sethi@thapar.edu', 'TIET-4M02-007', 'Mechanical', 4, true, 4.9),
  ('u4', 'tiet', '102401088', 'Simran Kaur', 'simran.kaur@thapar.edu', 'TIET-1C09-088', 'Civil', 1, false, 0),
  ('u5', 'tiet', '102205052', 'Devraj Malhotra', 'devraj.malhotra@thapar.edu', 'TIET-3E22-052', 'Electrical', 3, true, 4.4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.items (id, institution_id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state)
VALUES
  ('i1', 'tiet', 'u3', 'Canon EOS 200D DSLR', 'Electronics', 180, 3000, 42000, true, 'AVAILABLE'),
  ('i2', 'tiet', 'u2', 'A1 Engineering Drawing Board', 'Lab Equipment', 40, 500, 2200, false, 'CURRENTLY_RENTED'),
  ('i3', 'tiet', 'u5', 'Casio fx-991ES Plus Calculator', 'Electronics', 15, 200, 950, true, 'AVAILABLE'),
  ('i4', 'tiet', 'u3', 'Chemistry Lab Coat (M)', 'Lab Equipment', 20, 150, 600, false, 'RENTAL_REQUESTED'),
  ('i5', 'tiet', 'u2', 'Thomas'' Calculus, 14th Ed.', 'Textbooks', 10, 100, 850, true, 'AVAILABLE')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.requests (id, institution_id, requester_id, idempotency_key, title, category, description, duration_days, max_budget_per_day, urgency, created_at, offers_count)
VALUES
  ('r1', 'tiet', 'u4', 'seed-r1', 'Need a DSLR for photography club shoot', 'Electronics', 'Covering the annual cultural fest for 3 days, need a camera with a decent zoom lens.', 3, 200, 'HIGH', '2026-09-02T10:15:00Z', 0),
  ('r2', 'tiet', 'u1', 'seed-r2', 'Drafting board for CAD submission', 'Lab Equipment', 'Semester-end drafting submission due Friday, need a full A1 board.', 4, 50, 'CRITICAL', '2026-09-03T08:40:00Z', 0),
  ('r3', 'tiet', 'u2', 'seed-r3', 'Scientific calculator for exam', 'Electronics', 'Lost mine before the mid-sem, just need it for one exam day.', 1, 20, 'CRITICAL', '2026-09-04T06:05:00Z', 0)
ON CONFLICT (id) DO NOTHING;
