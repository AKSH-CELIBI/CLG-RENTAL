# Security Architecture & OWASP ASVS Level 2 Report

## 1. Threat Model & Trust Boundaries
- **Deployment architecture:** Next.js 15 App Router on **Vercel** + Managed PostgreSQL & Auth on **Supabase Cloud**.
- **Tenancy model:** Multi-college schema (`public.colleges` with `allowed_email_domains`, launching with `tiet` / `thapar.edu`). All marketplace queries and RLS policies scope records by `institution_id`.
- **Auth boundary:** Cookie-backed HTTP-only sessions via `@supabase/ssr`, refreshed in `middleware.ts`. Browser clients never hold the `SUPABASE_SERVICE_ROLE_KEY`.
- **Database boundary:** Direct `anon` access to all tables is revoked. Direct `authenticated` writes to `student_profiles`, `users`, `items`, `requests`, `contracts`, `offers`, `audit_logs`, and `rate_limit_buckets` are revoked. All sensitive mutations execute through validated Next.js API routes and `SECURITY DEFINER` PostgreSQL RPCs with pinned `search_path = public`.

---

## 2. Sensitive PII Encryption & Minimization Choice
- **Target PII:** `student_profiles.phone_number` and `student_profiles.college_id` (institutional ID card number).
- **Chosen approach:** **Application-layer Authenticated Encryption (AES-256-GCM)** via Node.js standard `node:crypto` (`lib/security/pii-crypto.ts`) using a server-only 256-bit `PII_ENCRYPTION_KEY`, combined with **blind-index HMAC-SHA256** (`college_id_hmac`) for uniqueness enforcement and **data minimization** (`users.college_id = 'REDACTED'`, `student_profiles.phone_number` masked to `••••••<last4>`).
- **Why application-layer AES-256-GCM over Supabase Vault or DB-only `pgcrypto`:**
  1. **Zero plaintext in DB/logs:** Plaintext phone numbers and college card IDs are encrypted inside the Next.js server process *before* calling `save_student_profile`, so neither Postgres query logs, read-replicas, nor database backups contain plaintext PII or the decryption key.
  2. **Avoids Vault per-row bloat:** Supabase Vault is built for low-cardinality application secrets/API keys, not per-user PII rows.
  3. **Context binding (AAD):** Each ciphertext binds `student_profiles:<userId>:<field>` as Additional Authenticated Data, preventing ciphertext swapping across users or columns.
- **Limitation:** Key rotation requires a batch re-encryption script if `PII_ENCRYPTION_KEY` is rotated (keep old key during dual-read window).

---

## 3. Post-Quantum Cryptography (PQC) Posture
- **No custom or hand-rolled cryptography:** All cryptographic primitives come exclusively from standard vetted libraries (`node:crypto` / OpenSSL, Supabase Auth JWT/OTP, PostgreSQL `sha256` & `gen_random_uuid`).
- **Transport layer:** Rely on **TLS 1.3 with hybrid post-quantum key exchange (`X25519MLKEM768`)**, which **Vercel Edge Network enables by default** for incoming HTTPS connections. This mitigates "Harvest Now, Decrypt Later" attacks against session traffic and OTP/PII form submissions.
- **Explicit limits:**
  - **Authentication certificates remain classical (ECDSA / RSA):** Post-quantum signature certificates (`ML-DSA` / `SLH-DSA`) are not yet generally available across public WebPKI CAs and browser trust stores.
  - **Backend hops & at-rest:** Connection between Vercel functions and Supabase Cloud relies on Supabase's TLS configuration; at-rest symmetric encryption (AES-256-GCM) already provides strong quantum resistance against Grover's algorithm (128-bit post-quantum security margin).

---

## 4. Security Controls Implemented
- **Student Verification:** 6-digit OTP sent exclusively to active allowlisted college domains (`public.colleges`, initially `thapar.edu`) via `/api/auth/otp/send` and `/api/auth/otp/verify`, plus unique normalized `roll_number` and `college_id_hmac` constraints.
- **Rate Limiting:** Postgres-backed atomic fixed-window buckets (`public.rate_limit_buckets` + `check_rate_limit`) applied to OTP send/verify, profile updates, requests, items, offers, and contract transitions.
- **CSRF Protection:** `SameSite=Lax` SSR auth cookies + `Sec-Fetch-Site` / `Origin` / `Referer` verification (`verifySameOrigin`) on all mutating endpoints.
- **Security Headers:** Per-request cryptographic nonce CSP (`script-src 'self' 'nonce-...' 'strict-dynamic'`), `HSTS` (2 years, `includeSubDomains; preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin`.
- **Audit Logging:** Append-only `public.audit_logs` recording OTP requests/verifications, profile saves, item/request/offer/contract mutations, CSRF blocks, and rate-limit hits (IPs stored only as salted SHA-256 hashes).
- **RLS Testing:** `supabase/tests/rls_isolation.test.sql` (pgTAP suite proving `anon`, cross-user, and cross-college isolation).

---

## 5. OWASP ASVS v4.0.3 Level 2 Checklist Report

| ASVS Section | Status | Implementation & Notes |
|---|---|---|
| **V1 Architecture & Threat Modeling** | **Met** | Trust boundaries, service-role isolation, and server-side business rules documented here and enforced via RPCs. |
| **V2 Authentication** | **Met** | Passwordless 6-digit institutional email OTP via Supabase Auth (`@thapar.edu` domain gate), rate-limited send/verify, HTTP-only SSR cookies (`@supabase/ssr`). *(Note: MFA/TOTP for admin panel added/scoped in Phase 5).* |
| **V3 Session Management** | **Met** | Cookie-backed sessions refreshed in `middleware.ts`, `signOut()` clears session & cookies; no JWTs in `localStorage` or URLs. |
| **V4 Access Control** | **Met** | Every API route verifies `getAuthenticatedUser` & `is_verified`; contract transitions enforce exact participant role (`owner` vs `borrower`) in SQL `FOR UPDATE` RPC; strict RLS verified by pgTAP tests. |
| **V5 Validation & Sanitization** | **Met** | Strict `zod` schemas on every API route (`lib/api-validators.ts`), `idSchema` regex rejection, parameterized Postgres/Supabase queries, React auto-escaping. |
| **V6 Stored Cryptography** | **Met** | AES-256-GCM (`node:crypto`) with per-record AAD for `phone_number` and `college_id`; HMAC-SHA256 blind indexing; `gen_random_uuid()` IDs. |
| **V7 Error Handling & Logging** | **Partially Met** | Generic client error messages + `mapPostgresError` + `audit_logs` implemented; **Sentry & structured JSON logger deferred to Phase 6**. |
| **V8 Data Protection** | **Met** | `users` PII stripped (`REDACTED`), unauthenticated `/api/requests` & `/api/items` mask peer IDs, `contracts` & `student_profiles` strictly owner-scoped. |
| **V9 Communications** | **Met** | HSTS preload + TLS 1.3 (`X25519MLKEM768` on Vercel) + `upgrade-insecure-requests` CSP. |
| **V10 Malicious Code** | **Partially Met** | No `eval`/`dangerouslySetInnerHTML`; `npm audit` & secret scanning CI pipeline scheduled in **Phase 6**. |
| **V11 Business Logic** | **Met** | Atomic `FOR UPDATE` contract creation/transition, `EXCLUDE USING gist` date-overlap constraint, scoped idempotency keys, self-rental check. |
| **V12 Files & Resources** | **N/A (currently)** | No file upload endpoints exist yet; when item photos are added, signed Supabase Storage URLs + MIME/size checks required. |
| **V13 API & Web Services** | **Met** | Typed DTOs, JSON parsing guards, CSRF origin checks, Postgres rate limiting (`429`), no GraphQL/XML parsers. |
| **V14 Configuration** | **Partially Met** | Security headers (`CSP` nonce, `XFO`, `XCTO`, `Referrer-Policy`), `poweredByHeader: false`; `.env.example` & CI checks completed in **Phase 6**. |
