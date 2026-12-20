# Pilot Launch Checklist (Target: End of February 2027)

## 1. Technical Readiness
- [ ] Refresh `package-lock.json` (`npm install`) and verify GitHub Actions **CI** passes (`lint`, `typecheck`, `test`, `build`, `npm audit`, Gitleaks).
- [ ] Apply all 11 migrations in `supabase/migrations/` to Staging first, run `supabase test db` (`pgTAP`), then apply to Production.
- [ ] Verify `supabase/seed.sql` was **NOT** run on Production (`SELECT count(*) FROM public.users;` should equal `0` before real signups).
- [ ] Configure custom SMTP (Resend/Brevo) in Supabase Auth so `@thapar.edu` OTP delivery does not hit Supabase's default 2-emails/hour limit.
- [ ] Verify `PII_ENCRYPTION_KEY` is generated (32 bytes), set in Vercel Production, and backed up offline in a password manager.
- [ ] Verify `PAYMENTS_ENABLED=false` and `NEXT_PUBLIC_PAYMENTS_ENABLED=false` (Direct UPI mode) for pilot launch.
- [ ] Confirm `/api/health` returns `200 { "status": "ok" }` and Sentry receives a test error event.
- [ ] Promote 1–2 admin accounts (`users.role = 'ADMIN'`) for dispute triage at `/admin`.

## 2. Legal & Compliance (India DPDP Act, 2023 + Marketplace Rules)
- [ ] Publish Privacy Policy & Terms of Service (adapted from [LEGAL_DPDP_TEMPLATE.md](./LEGAL_DPDP_TEMPLATE.md)) on `/privacy` and `/terms` links and link them inside `AuthDialog`.
- [ ] Obtain **explicit, itemized consent** before collecting student profile PII (`roll_number`, `college_id`, `phone_number`, `hostel_name`) as required under Section 6 of the Digital Personal Data Protection Act, 2023 (DPDP Act).
- [ ] Designate a **Grievance Redressal Contact** (email + response SLA <= 7 days) in the Privacy Policy as required for Data Fiduciaries under the DPDP Act.
- [ ] Provide a mechanism for students to exercise **Right to Correction and Erasure** (Section 12 DPDP Act: allow account deletion / PII erasure request once active rental contracts are closed).
- [ ] Maintain **Zero-Platform-Escrow / Intermediary Disclaimer** while `PAYMENTS_ENABLED=false`: explicitly state that CLG-RENTAL is a campus discovery & contracting bulletin board, not a payment aggregator, and peer-to-peer UPI settlements occur directly between students.
- [ ] *(Before enabling `PAYMENTS_ENABLED=true` later)*: Register legal entity, complete Razorpay Merchant + Route KYC, publish Refund & Cancellation policy, and consult a CA regarding GST/TCS obligations.

## 3. Operational Readiness (TIET Campus Pilot)
- [ ] Run a closed beta with 10–15 trusted TIET peers across 2–3 hostels (e.g., Hostel J, Hostel K, Hostel PG) for 1 week before campus-wide launch.
- [ ] Verify `@thapar.edu` emails arrive in inbox (not Spam/Quarantine on Thapar's Microsoft 365/Google Workspace mail server — if quarantined, configure DKIM/SPF on your custom SMTP domain!).
- [ ] Define standard campus handover & return checkpoints (e.g., COS complex, Central Library entrance, or Hostel security desk during daylight hours).
- [ ] Establish a 24-hour SLA for reviewing open disputes in `/admin`.
- [ ] Schedule weekly Supabase backup verification and monitor `audit_logs` / Sentry alerts daily during launch week.
