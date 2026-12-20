# Operations: Supabase Migrations, Monitoring & Backups

## 1. Supabase Migration Workflow (Staging vs Production)

### Rules
- **Never edit an already-applied migration file.** Always create a new timestamped `.sql` file under `supabase/migrations/`.
- Keep `supabase/seed.sql` strictly for local/staging dev (`supabase db reset`). Never put dummy seed data inside `supabase/migrations/`.

### Automated Workflow (Recommended — GitHub Actions)
1. Create a **Staging** Supabase project and a **Production** Supabase project.
2. Add GitHub Repository Secrets:
   - `SUPABASE_ACCESS_TOKEN` (from Supabase Account -> Access Tokens)
   - `STAGING_SUPABASE_PROJECT_REF`, `STAGING_SUPABASE_DB_PASSWORD`
   - `PROD_SUPABASE_PROJECT_REF`, `PROD_SUPABASE_DB_PASSWORD`
3. Every push to `main` touching `supabase/migrations/**` runs `.github/workflows/supabase-migrations.yml`:
   - Starts an ephemeral Supabase Postgres instance and executes `supabase test db` (`pgTAP` RLS isolation tests).
   - Pushes migrations to **Staging** automatically if tests pass.
4. To deploy to **Production**, open **GitHub -> Actions -> Supabase Migrations -> Run workflow -> target: `production`** (protected by GitHub Environment manual approval).

### Manual Fallback via Supabase Dashboard
If you cannot run the Supabase CLI:
1. Open the target Supabase Dashboard -> **SQL Editor**.
2. Apply any new files from `supabase/migrations/` in chronological filename order.
3. Verify `SELECT count(*) FROM public.colleges;` returns `1` (`tiet`).

---

## 2. Backups & Disaster Recovery Note
- **Database backups:**
  - **Supabase Free Tier:** Daily automated backups (7-day retention); restore creates a new project or overwrites via support/dashboard.
  - **Supabase Pro Tier:** Supports **Point-in-Time Recovery (PITR)** for zero-data-loss rollback prior to accidental deletes or bad migrations.
  - **Periodic logical export (recommended before every production migration):**
    Run `pg_dump --schema=public --no-owner --no-acl "$PROD_DB_URL" > backup_$(date +%F).sql` or trigger a manual backup snapshot in Supabase Dashboard -> Database -> Backups before deploying schema changes.
- **Encryption key backup (CRITICAL):**
  - Store `PII_ENCRYPTION_KEY` in a password manager (e.g., 1Password / Bitwarden) offline as well as Vercel Environment Variables. If `PII_ENCRYPTION_KEY` is lost, encrypted `phone_number` and `college_id` values in `student_profiles` cannot be recovered even from a database backup.
