/*
# Seed expanded realistic dummy data

## Purpose
Populate the database with a realistic volume of users, items, requests,
and contracts so the published site feels active and populated on first
load. All names, emails, and item titles are realistic Indian college
student data (Thapar Institute context).

## What's added
- 15 additional users (20 total) across various departments and years
- 19 additional items (25 total) spread across all 5 categories
- 15 additional requests (20 total) with varied urgency and categories
- 7 additional contracts (10 total) in different lifecycle states

## Notes
- All IDs use consistent patterns (u6-u20, i7-i25, r6-r20, c4-c10)
- ON CONFLICT DO NOTHING ensures idempotency
- Existing seed data (u1-u5, i1-i6, r1-r5, c1-c3) is preserved
*/

-- ========== ADDITIONAL USERS ==========
INSERT INTO users (id, name, email, college_id, department, academic_year, is_verified, trust_score)
VALUES
  ('u6', 'Arjun Reddy', 'arjun.reddy@thapar.edu', 'TIET-2C05-033', 'Computer Science', 2, true, 4.5),
  ('u7', 'Sneha Patel', 'sneha.patel@thapar.edu', 'TIET-3E11-076', 'Electronics', 3, true, 4.7),
  ('u8', 'Karan Singh', 'karan.singh@thapar.edu', 'TIET-1M03-012', 'Mechanical', 1, false, 0),
  ('u9', 'Ananya Gupta', 'ananya.gupta@thapar.edu', 'TIET-4C17-091', 'Computer Science', 4, true, 4.9),
  ('u10', 'Vikram Jain', 'vikram.jain@thapar.edu', 'TIET-2E08-045', 'Electrical', 2, true, 4.3),
  ('u11', 'Ishita Sharma', 'ishita.sharma@thapar.edu', 'TIET-3M14-068', 'Mechanical', 3, true, 4.6),
  ('u12', 'Aditya Verma', 'aditya.verma@thapar.edu', 'TIET-1C02-027', 'Civil', 1, false, 0),
  ('u13', 'Pooja Desai', 'pooja.desai@thapar.edu', 'TIET-4E19-054', 'Electronics', 4, true, 4.8),
  ('u14', 'Rahul Nair', 'rahul.nair@thapar.edu', 'TIET-2M06-081', 'Mechanical', 2, true, 4.2),
  ('u15', 'Megha Iyer', 'megha.iyer@thapar.edu', 'TIET-3C20-015', 'Computer Science', 3, true, 4.5),
  ('u16', 'Sahil Khanna', 'sahil.khanna@thapar.edu', 'TIET-1E04-099', 'Electrical', 1, false, 0),
  ('u17', 'Riya Bhat', 'riya.bhat@thapar.edu', 'TIET-4M10-037', 'Mechanical', 4, true, 4.7),
  ('u18', 'Dhruv Kapoor', 'dhruv.kapoor@thapar.edu', 'TIET-2C16-070', 'Computer Science', 2, true, 4.4),
  ('u19', 'Tanvi Rao', 'tanvi.rao@thapar.edu', 'TIET-3E07-022', 'Electronics', 3, true, 4.6),
  ('u20', 'Yash Aggarwal', 'yash.aggarwal@thapar.edu', 'TIET-1M09-058', 'Mechanical', 1, false, 0)
ON CONFLICT (id) DO NOTHING;

-- ========== ADDITIONAL ITEMS ==========
INSERT INTO items (id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state)
VALUES
  ('i7', 'u3', 'Nikon D3500 with 18-55mm Lens', 'Electronics', 150, 2500, 38000, true, 'AVAILABLE'),
  ('i8', 'u7', 'Bose SoundLink Bluetooth Speaker', 'Electronics', 60, 800, 6500, false, 'AVAILABLE'),
  ('i9', 'u9', 'Wacom Intuos Pro M Drawing Tablet', 'Electronics', 80, 1500, 12000, true, 'AVAILABLE'),
  ('i10', 'u5', 'HP 17-inch Scientific Calculator', 'Electronics', 12, 150, 700, false, 'AVAILABLE'),
  ('i11', 'u11', 'Mechanical Engineering Drafting Toolkit', 'Lab Equipment', 30, 400, 1800, false, 'AVAILABLE'),
  ('i12', 'u3', 'Chemistry Glassware Set (Beakers, Flasks)', 'Lab Equipment', 25, 300, 1200, false, 'AVAILABLE_AGAIN'),
  ('i13', 'u14', 'Physics Lab Multimeter & Oscilloscope', 'Lab Equipment', 50, 700, 3500, true, 'AVAILABLE'),
  ('i14', 'u2', 'Organic Chemistry by Clayden, 2nd Ed.', 'Textbooks', 8, 80, 600, true, 'AVAILABLE'),
  ('i15', 'u9', 'Data Structures and Algorithms in Java', 'Textbooks', 10, 100, 750, true, 'AVAILABLE'),
  ('i16', 'u13', 'Engineering Mathematics by B.S. Grewal', 'Textbooks', 7, 70, 500, false, 'AVAILABLE'),
  ('i17', 'u7', 'Signals and Systems by Oppenheim', 'Textbooks', 12, 120, 900, true, 'AVAILABLE_AGAIN'),
  ('i18', 'u10', 'Folding Study Desk with LED Lamp', 'Furniture', 20, 350, 2800, false, 'AVAILABLE'),
  ('i19', 'u5', 'Ergonomic Office Chair (Adjustable)', 'Furniture', 30, 500, 4000, true, 'AVAILABLE'),
  ('i20', 'u15', 'Bean Bag + Floor Cushion Set', 'Furniture', 15, 200, 1500, false, 'AVAILABLE'),
  ('i21', 'u3', 'Canon PIXMA Wireless Printer', 'Electronics', 45, 600, 4500, false, 'RENTAL_REQUESTED'),
  ('i22', 'u11', 'Soldering Iron Station with Accessories', 'Lab Equipment', 18, 250, 900, false, 'AVAILABLE'),
  ('i23', 'u9', 'Raspberry Pi 4 Starter Kit', 'Electronics', 35, 500, 3200, true, 'CURRENTLY_RENTED'),
  ('i24', 'u7', 'Strength of Materials by R.K. Bansal', 'Textbooks', 6, 60, 450, false, 'AVAILABLE'),
  ('i25', 'u13', 'Digital Storage Oscilloscope (100 MHz)', 'Lab Equipment', 70, 1000, 5500, true, 'APPROVED')
ON CONFLICT (id) DO NOTHING;

-- ========== ADDITIONAL REQUESTS ==========
INSERT INTO requests (id, requester_id, title, category, description, duration_days, max_budget_per_day, urgency, created_at, offers_count)
VALUES
  ('r6', 'u6', 'Need a drawing tablet for UI design project', 'Electronics', 'Working on a semester-long UI/UX project, need a pressure-sensitive tablet for wireframing and prototyping.', 21, 80, 'HIGH', '2026-09-05T09:30:00Z', 2),
  ('r7', 'u8', 'Mechanical drafting tools for first-year workshop', 'Lab Equipment', 'First workshop assignment, need a full drafting toolkit for 2 weeks. New to campus, dont want to buy.', 14, 30, 'MEDIUM', '2026-09-04T14:10:00Z', 1),
  ('r8', 'u10', 'Bluetooth speaker for tech fest stall', 'Electronics', 'Our club has a stall at the tech fest, need a decent speaker for 5 days to play demos and music.', 5, 60, 'MEDIUM', '2026-09-06T11:45:00Z', 3),
  ('r9', 'u12', 'Scientific calculator for mid-sem exam', 'Electronics', 'Lost my calculator right before exams. Just need one for 3 days of exams.', 3, 15, 'CRITICAL', '2026-09-07T06:20:00Z', 0),
  ('r10', 'u15', 'DSA textbook for placement prep', 'Textbooks', 'Preparing for campus placements, need this book for at least a month to practice problems.', 30, 10, 'HIGH', '2026-09-03T16:00:00Z', 2),
  ('r11', 'u14', 'Oscilloscope for electronics lab project', 'Lab Equipment', 'Final-year project on signal processing, need an oscilloscope for the entire semester.', 90, 70, 'HIGH', '2026-09-01T10:30:00Z', 1),
  ('r12', 'u4', 'Study desk for hostel room this semester', 'Furniture', 'New hostel room has no desk. Need one for the whole semester for studying.', 120, 20, 'MEDIUM', '2026-08-28T13:15:00Z', 2),
  ('r13', 'u16', 'Engineering Mathematics textbook for Sem 1', 'Textbooks', 'First semester, cant afford the new edition. Need it for the full semester.', 120, 7, 'LOW', '2026-08-27T09:00:00Z', 1),
  ('r14', 'u6', 'Raspberry Pi for IoT hackathon', 'Electronics', 'Participating in a 48-hour IoT hackathon next weekend, need a Raspberry Pi kit with sensors.', 7, 35, 'CRITICAL', '2026-09-08T05:45:00Z', 3),
  ('r15', 'u17', 'Soldering station for mini-project', 'Lab Equipment', 'Building a line-following robot, need a soldering station for 10 days to assemble the circuit.', 10, 18, 'MEDIUM', '2026-09-05T18:30:00Z', 1),
  ('r16', 'u18', 'Ergonomic chair for coding marathon', 'Furniture', 'Have a 36-hour hackathon coming up, my current chair is broken. Need a decent one for a week.', 7, 30, 'HIGH', '2026-09-06T20:00:00Z', 0),
  ('r17', 'u19', 'Signals and Systems textbook for mid-sems', 'Textbooks', 'Need to cram for mid-sems, the library copy is taken. Just need it for 2 weeks.', 14, 12, 'HIGH', '2026-09-04T07:15:00Z', 2),
  ('r18', 'u20', 'Chemistry glassware for lab submission', 'Lab Equipment', 'Missed a lab session, need to repeat the titration experiment at home. Need glassware for 4 days.', 4, 25, 'CRITICAL', '2026-09-08T03:30:00Z', 0),
  ('r19', 'u11', 'DSLR for mechanical workshop documentation', 'Electronics', 'Need to document our workshop project with good quality photos for the report submission.', 2, 200, 'MEDIUM', '2026-09-07T15:00:00Z', 1),
  ('r20', 'u13', 'Wireless printer for thesis printing', 'Electronics', 'Final thesis submission next week, need to print 200+ pages. Library printer is always queued.', 5, 45, 'HIGH', '2026-09-06T08:00:00Z', 2)
ON CONFLICT (id) DO NOTHING;

-- ========== ADDITIONAL CONTRACTS ==========
INSERT INTO contracts (id, item_id, borrower_id, owner_id, start_date, end_date, agreed_daily_rate, deposit_amount, state, e_signature_hash)
VALUES
  ('c4', 'i7', 'u6', 'u3', '2026-09-05', '2026-09-26', 150, 2500, 'CURRENTLY_RENTED', '0x7a2c...e41'),
  ('c5', 'i9', 'u15', 'u9', '2026-09-06', '2026-09-27', 80, 1500, 'APPROVED', NULL),
  ('c6', 'i8', 'u10', 'u7', '2026-09-07', '2026-09-12', 60, 800, 'RENTAL_REQUESTED', NULL),
  ('c7', 'i14', 'u6', 'u2', '2026-09-03', '2026-09-17', 8, 80, 'CURRENTLY_RENTED', '0x3b8f...a72'),
  ('c8', 'i19', 'u4', 'u5', '2026-08-29', '2026-12-29', 30, 500, 'APPROVED', NULL),
  ('c9', 'i12', 'u20', 'u3', '2026-09-08', '2026-09-12', 25, 300, 'RENTAL_REQUESTED', NULL),
  ('c10', 'i23', 'u6', 'u9', '2026-09-05', '2026-09-12', 35, 500, 'CURRENTLY_RENTED', '0x5d1e...c09')
ON CONFLICT (id) DO NOTHING;