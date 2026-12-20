# Legal Templates: Privacy Policy & Terms of Use (India DPDP Act, 2023)

> **Disclaimer:** This is an engineering/compliance draft template for your TIET campus pilot—not formal legal advice. Have a faculty advisor or legal counsel review before broad public launch.

---

## Part A: Privacy Notice (Aligned with India's Digital Personal Data Protection Act, 2023)

1. **Who We Are (Data Fiduciary):**
   CLG-RENTAL ("we", "platform") is a student-run campus rental marketplace operated for students of Thapar Institute of Engineering and Technology (TIET), Patiala.
   **Grievance Officer / Contact:** `[Insert Your Name]`, `[Insert Official Contact Email]`, TIET Patiala.

2. **What Personal Data We Collect & Why (Purpose Limitation):**
   - **Institutional Email (`@thapar.edu`):** To verify you are an active TIET student via 6-digit OTP.
   - **Name, Department, Academic Year & Roll Number:** To establish campus accountability and prevent duplicate accounts.
   - **Phone Number & Hostel Name (Encrypted at Rest via AES-256-GCM):** Revealed **only** to your verified rental counterparty **after** a rental contract is mutually `APPROVED`, strictly to coordinate physical handover/return on campus.
   - **College ID Card Number (Encrypted at Rest):** Collected solely for campus verification and dispute accountability.
   - **Technical Logs:** Salted SHA-256 hashes of IP addresses for rate-limiting and security audit logs (retained for 90 days).

3. **Explicit Consent & Withdrawal (DPDP Act Section 6):**
   By creating an account and submitting your student profile, you provide free, specific, informed, and unambiguous consent to process the above data strictly for peer-to-peer campus rentals. You may withdraw consent at any time after closing all active rental contracts.

4. **Your Rights Under the DPDP Act (Sections 11–13):**
   - **Right to Access:** View your stored profile and active contracts anytime in the app.
   - **Right to Correction & Erasure:** Update your hostel/phone in your profile, or email the Grievance Officer to permanently delete your account and personal records once no active/disputed contracts remain.
   - **Right to Grievance Redressal:** Contact `[Insert Email]` for any privacy concern; we respond within 7 working days.

5. **Data Security & Retention:**
   - All traffic is encrypted via TLS 1.3 (Vercel Edge with `X25519MLKEM768` post-quantum key exchange).
   - Phone numbers and College ID numbers are encrypted using AES-256-GCM before database storage.
   - We do not sell, rent, or share student data with third-party advertisers.

---

## Part B: Terms of Service (TIET Campus Pilot)

1. **Eligibility:** Open strictly to verified TIET students with an active `@thapar.edu` email address. Account sharing or impersonation is grounds for immediate suspension.
2. **Marketplace Role & Direct UPI Settlement:**
   During the pilot phase (`PAYMENTS_ENABLED=false`), CLG-RENTAL operates strictly as a peer-to-peer discovery and contract-tracking platform. All rental fees and refundable security deposits are settled directly between borrower and owner via UPI or cash at handover with **0% platform fee**.
3. **Handover & Condition Inspection:**
   Both parties should inspect the item in person at handover (recommended at well-lit campus spots such as COS or Hostel gates) before the borrower clicks **Confirm handover**.
4. **Return, Damage & Disputes:**
   - Borrowers must return items in the agreed condition by `end_date`.
   - Owners confirm condition before releasing the deposit (`Confirm condition & release deposit`).
   - Either party may click **Report problem** to freeze the contract for Campus Admin review.
5. **Prohibited Items:** No illegal, hazardous, controlled, or university-prohibited items may be listed or requested.
6. **Limitation of Liability:** CLG-RENTAL facilitates peer introductions and digital records; individual users remain responsible for the physical care, custody, and lawful exchange of their personal property.
