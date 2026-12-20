# CLG-RENTAL — System Architecture Summary (TIET Faculty Review)

## Problem & Campus Solution
Students at TIET frequently buy expensive textbooks, calculators, drafting boards, and lab kits for a single semester or hackathon, creating financial waste and e-waste. **CLG-RENTAL** solves this through a **reverse marketplace**: borrowers broadcast verified short-term requests, and peers who already own matching gear respond with offers or direct bookings.

## High-Level Architecture
- **Frontend & Edge Layer (Next.js 15 App Router + Vercel):**
  Server-rendered initial catalog (`RequestsClient` hydrated by `loadInitialMarketplaceData`) paired with strict Content Security Policy (per-request cryptographic nonces), HSTS, and TLS 1.3 (`X25519MLKEM768` post-quantum hybrid key exchange).
- **Identity & Campus Verification (Supabase Auth + Postgres Config):**
  Passwordless **6-digit email OTP** restricted to active allowlisted college domains (`public.colleges`, starting with `@thapar.edu`), combined with unique institutional roll-number and college-ID blind-index checks. Designed multi-tenant by `institution_id` so other campuses can be onboarded without schema changes.
- **Transactional Integrity & Concurrency Control (PostgreSQL):**
  - Six-stage role-enforced contract state machine (`RENTAL_REQUESTED -> APPROVED -> CURRENTLY_RENTED -> RETURNED -> COMPLETED`, plus `REJECTED`, `CANCELLED`, `DISPUTED`) implemented inside `SECURITY DEFINER` row-locking (`FOR UPDATE`) SQL RPCs.
  - PostgreSQL `EXCLUDE USING gist` date-range constraint makes double-booking an item mathematically impossible at the database layer.
- **Privacy & Security Controls (OWASP ASVS Level 2 & India DPDP Act):**
  - Strict Row-Level Security (RLS) isolates private contracts, messages, notifications, and profiles per participant; verified by an automated `pgTAP` test suite.
  - Sensitive student PII (`phone_number`, `college_id`) is encrypted at rest using **AES-256-GCM** (`node:crypto`) before database storage and revealed only to the active rental counterparty after contract approval.
  - Postgres-backed rate limiting, CSRF origin checks, and an append-only `audit_logs` table protect all write paths.
- **Launch & Monetization Readiness:**
  Ships with live Supabase Realtime contract chat, owner return confirmation, dispute resolution admin panel, peer trust-score reviews, and an **integer-paise payment ledger** behind a feature flag (`OFF` by default -> Direct P2P UPI at 0% fee for the Feb 2027 pilot; ready for Razorpay hosted checkout + 20% fee once entity KYC is completed).
