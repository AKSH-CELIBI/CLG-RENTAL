# Payments Architecture, KYC Requirements & Direct-UPI Fallback

## 1. Feature Flag (OFF by Default)
- Server flag: `PAYMENTS_ENABLED=false` (must be `'true'` to enable `/api/payments/*`).
- Client UI flag: `NEXT_PUBLIC_PAYMENTS_ENABLED=false`.
- All monetary ledger calculations run in **integer paise (`bigint`, 1 INR = 100 paise)** with **20% (`2000 bps`) commission on the rental fee only** and **0% commission on the refundable security deposit**.
- Card and UPI credentials **never touch CLG-RENTAL servers** — borrowers are redirected to Razorpay's hosted Payment Link checkout (`checkoutUrl`).

## 2. Which Parts Require a Registered Business & Gateway KYC

| Capability | Requires Registered Business / KYC? | Details |
|---|---|---|
| **Receiving borrower payments into your account** (Razorpay Payment Links / Orders) | **Yes (Individual / Sole Prop or Entity KYC)** | Requires PAN, Aadhaar/bank account verification, live privacy policy, terms of service, refund policy, and business category approval from Razorpay. |
| **Marketplace Split Payments & Escrow** (holding deposit, keeping 20% fee, auto-settling 80% to owner via **Razorpay Route**) | **Yes (Registered Business + RBI/Marketplace KYC)** | Razorpay Route / linked-account split settlements typically require a registered legal entity (Sole Proprietorship with Udyam/GST, LLP, or Pvt Ltd), current bank account, and compliance review under RBI Payment Aggregator guidelines. You **cannot** legally act as an unregulated escrow holding third-party funds without PA/marketplace onboarding. |
| **Automated Refunds & Reversals** | **Yes (requires active Razorpay merchant account)** | Refunds (`POST /api/payments/refunds`) and `COMMISSION_REVERSAL` ledger entries execute against captured Razorpay payments. |
| **Direct Peer-to-Peer UPI Fallback** (`PAYMENTS_ENABLED=false`) | **No** | Students pay each other directly using their own UPI apps (GPay/PhonePe/BHIM) during in-person campus handover. Platform collects **0% commission** and touches **zero funds**. |

## 3. Recommended Pilot Fallback (If Ineligible for Split Payments)
If you are a solo student developer without a registered business or Razorpay Route approval by February 2027:
1. Keep `PAYMENTS_ENABLED=false` and `NEXT_PUBLIC_PAYMENTS_ENABLED=false`.
2. Students agree on terms via the platform contract (`APPROVED`), meet on campus (e.g., TIET COS / Hostel gate), inspect the item, and settle rental fee + refundable deposit directly via **P2P UPI** (`0%` platform fee).
3. Use the contract lifecycle (`START_RENTAL` -> `INITIATE_RETURN` -> `CONFIRM_RETURN`) as the timestamped campus accountability trail.
4. Once you register an entity and obtain Razorpay Route KYC, flip the feature flags to `'true'`, add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and schedule a Vercel Cron `POST /api/payments/reconcile` (`Authorization: Bearer $CRON_SECRET`) every 15 minutes.
