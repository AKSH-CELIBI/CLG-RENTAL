# CLG-RENTAL (TIET Campus Reverse Rental Marketplace)

Campus-only reverse marketplace built for **TIET Patiala** (`@thapar.edu`): students post what gear they need (textbooks, calculators, lab equipment, electronics, furniture), verified peers offer matching items, and rentals progress through a role-enforced contract lifecycle.

---

## Before You Deploy (Important First Step)

Several dependencies were added (`@supabase/ssr`, `zod`, `@sentry/nextjs`, `eslint`, `eslint-config-next`, `vitest`) in this repository without regenerating `package-lock.json` offline. Before pushing to GitHub CI (`npm ci`):
- If you have Node.js locally, run `npm install` inside `CLG-RENTAL/` and commit the updated `package-lock.json`.
- If you cannot run commands locally, you can temporarily trigger a lockfile update via GitHub Codespaces (click **Code -> Codespaces -> Create codespace on main** in GitHub and run `npm install && git add package-lock.json && git commit -m "chore: refresh lockfile" && git push`).

---

## Click-by-Click Hosting Guide (Supabase Cloud + GitHub + Vercel)

### Part 1: Create Your Supabase Cloud Database (Production)
1. Go to [https://supabase.com](https://supabase.com) and click **Start your project** (sign in with GitHub).
2. Click **New project**:
   - **Organization:** Select or create your org.
   - **Name:** `clg-rental-prod`
   - **Database Password:** Click **Generate a password** and save it in a password manager.
   - **Region:** Choose **Mumbai (`ap-south-1`)** (closest to Patiala/India).
   - Click **Create new project** and wait ~2 minutes for provisioning.
3. **Collect your API keys:**
   - In the left sidebar, click **Project Settings** (gear icon) -> **API**.
   - Copy **Project URL** -> this is `NEXT_PUBLIC_SUPABASE_URL`.
   - Copy **`anon` `public`** key -> this is `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Reveal and copy **`service_role` `secret`** key -> this is `SUPABASE_SERVICE_ROLE_KEY` (**never expose this in client code or GitHub**).
4. **Configure 6-digit Email OTP Authentication:**
   - In the left sidebar, click **Authentication** -> **Providers** -> **Email**.
   - Ensure **Enable Email provider** is ON and **Confirm email** is ON.
   - Click **Authentication** -> **Email Templates** -> **Magic Link** (used by `signInWithOtp`).
   - Edit the body so students see the 6-digit OTP code clearly:
     ```html
     <h2>Verify your TIET email</h2>
     <p>Your 6-digit verification code for College Rentals is:</p>
     <p style="font-size:24px;font-weight:bold;letter-spacing:4px;">{{ .Token }}</p>
     <p>This code expires in 10 minutes.</p>
     ```
   - Click **Save**.
   - *(Recommended)* In **Authentication -> Rate Limits**, verify email sending limits match your pilot size (for >20 emails/hour on Supabase Free tier, connect a custom SMTP provider such as Resend or Brevo under **Project Settings -> Authentication -> SMTP Settings**).
5. **Apply all 11 SQL migrations (in exact filename order):**
   - Option A (**Dashboard — no CLI needed**):
     1. In Supabase left sidebar, click **SQL Editor** -> **New query**.
     2. Open each file in `supabase/migrations/` in **chronological order** (from `20260913201408_...` through `20261219000500_...`), paste its contents, and click **Run**.
     3. Verify success by running: `SELECT id, allowed_email_domains FROM public.colleges;` — you should see `tiet` with `['thapar.edu']`.
   - Option B (**Automated GitHub Actions CLI**): See [docs/OPERATIONS.md](./docs/OPERATIONS.md).
   - **Do NOT run `supabase/seed.sql` in production** (it is only for local/staging testing).
6. **Promote yourself as the first Campus Admin (optional, for `/admin` disputes):**
   - After you sign in once on the live app and save your student profile, run in Supabase **SQL Editor**:
     ```sql
     UPDATE public.users SET role = 'ADMIN' WHERE email = 'yourname@thapar.edu';
     ```

---

### Part 2: Push Code to GitHub & Configure CI
1. Go to [https://github.com/new](https://github.com/new), create a **Private** repository named `clg-rental`, and push this `CLG-RENTAL` folder to `main`.
2. Open the **Actions** tab on GitHub to confirm **CI** runs automatically on pull requests (`npm ci`, `lint`, `typecheck`, `test`, `build`, `npm audit`, and Gitleaks secret scan).
3. *(Optional for automated migrations)* Under **Settings -> Secrets and variables -> Actions**, add `SUPABASE_ACCESS_TOKEN`, `STAGING_SUPABASE_PROJECT_REF`, `STAGING_SUPABASE_DB_PASSWORD`, `PROD_SUPABASE_PROJECT_REF`, and `PROD_SUPABASE_DB_PASSWORD`.

---

### Part 3: Deploy to Vercel
1. Go to [https://vercel.com](https://vercel.com) and click **Sign Up / Continue with GitHub**.
2. Click **Add New... -> Project** and **Import** your `clg-rental` GitHub repository.
3. Under **Configure Project**:
   - **Framework Preset:** `Next.js` (auto-detected).
   - **Root Directory:** Keep `./` (or select `CLG-RENTAL` if nested in a monorepo).
4. Expand **Environment Variables** and add every required variable from [.env.example](./.env.example):
   - **Public (all environments):**
     - `NEXT_PUBLIC_SUPABASE_URL` = your Supabase Project URL
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase `anon` key
     - `NEXT_PUBLIC_PAYMENTS_ENABLED` = `false`
   - **Server-Only (Production & Preview):**
     - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
     - `PII_ENCRYPTION_KEY` = generate 64 hex chars via `openssl rand -hex 32` (or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) and **back it up in your password manager!**
     - `RATE_LIMIT_SALT` = generate 32 hex chars (`crypto.randomBytes(16).toString('hex')`)
     - `PAYMENTS_ENABLED` = `false`
   - *(Optional)* `NEXT_PUBLIC_SENTRY_DSN` / `SENTRY_DSN` if using Sentry error monitoring.
5. Click **Deploy**. Wait 1–2 minutes for the build to finish.
6. **Configure Supabase Auth Redirect URLs:**
   - Copy your live Vercel URL (e.g., `https://clg-rental.vercel.app`).
   - Go to Supabase -> **Authentication -> URL Configuration**:
     - Set **Site URL** to `https://clg-rental.vercel.app`.
     - Add `https://clg-rental.vercel.app/**` and `https://*-yourteam.vercel.app/**` under **Redirect URLs**.
7. **Smoke-test the deployment:**
   - Visit `https://your-app.vercel.app/api/health` -> verify it returns HTTP `200` with `"status": "ok"` and `"database": true`.

---

## Documentation Index
- [Security & OWASP ASVS L2 Report](./SECURITY.md)
- [Payments, KYC & Direct-UPI Fallback](./docs/PAYMENTS.md)
- [Operations, Migrations & Backups](./docs/OPERATIONS.md)
- [Launch Checklist (Tech, DPDP Legal, Ops)](./docs/LAUNCH_CHECKLIST.md)
- [DPDP Privacy Policy & Terms Template](./docs/LEGAL_DPDP_TEMPLATE.md)
- [Faculty Architecture Pitch](./docs/FACULTY_PITCH.md)
