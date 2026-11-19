# Backend Documentation

The backend is a combination of Next.js API route handlers (running server-side) and a Supabase Postgres database (schema, RLS policies, and SECURITY DEFINER functions). The domain logic is expressed as TypeScript classes in `lib/models/`, and data access is encapsulated in `lib/services/`.

---

## 1. Domain Model Layer (`lib/models/`)

### 1.1 `Describable.ts` — the abstraction interface

```ts
export interface Describable {
  describe(): string;
}
```

A single-method interface (the abstraction in OOP). Every domain class implements it so any component can render a human-readable summary without knowing the concrete type.

### 1.2 `UserProfile.ts`

```ts
export class UserProfile implements Describable {
  constructor(
    public readonly id: string,
    public name: string,
    public email: string,
    public collegeId: string,
    public department: string,
    public academicYear: number,
    public isVerified: boolean,
    public trustScore: number,
  ) {}
  get initials(): string { ... }          // derived property
  hasInstitutionalEmail(): boolean { ... } // regex check for .edu / ac.in
  describe(): string { ... }
}
```

- `id` is `readonly` (immutable after construction).
- `initials` is a getter — derived, not stored.
- `hasInstitutionalEmail()` encapsulates the trust heuristic.

### 1.3 `RentalItem.ts`

```ts
export class RentalItem implements Describable {
  constructor(... public currentState: RentalState) {}
  get stateLabel(): string  // from STATE_META
  get stateColor(): string  // from STATE_META
  isOpenForRequests(): boolean  // AVAILABLE or AVAILABLE_AGAIN
  monthlyRate(): number          // dailyRate * 30
  rentToOwnEquity(months): number // min(monthlyRate * months, replacementCost)
  describe(): string
}
```

Encapsulates the item's availability rule and the rent-to-own equity formula. Getters for label/color avoid spreading `STATE_META` lookups across components.

### 1.4 `RentalContract.ts`

```ts
export class InvalidStateTransitionError extends Error {}

export class RentalContract implements Describable {
  constructor(... public state: RentalState, public eSignatureHash: string = '') {}
  private get stateIndex(): number
  isAtFinalStage(): boolean
  advance(): RentalState  // throws InvalidStateTransitionError if final
  durationDays(): number
  totalRentalFee(): number  // durationDays * agreedDailyRate
  describe(): string
}
```

The state machine is encapsulated here. `stateIndex` is private. `advance()` is the single sanctioned mutation. `InvalidStateTransitionError` is a custom error (inheritance from `Error`) so callers can distinguish it.

### 1.5 `MarketplaceRequest.ts`

```ts
export class MarketplaceRequest implements Describable {
  constructor(... public urgency: Urgency, public createdAt: string, public offersCount = 0) {}
  totalBudget(): number  // durationDays * maxBudgetPerDay
  describe(): string
}
```

### 1.6 Shared types (`lib/types/marketplace.ts`)

- `RentalState` enum (6 states).
- `RENTAL_STATE_ORDER` array — the single source of truth for the lifecycle order, used by both the client and the `/advance` route.
- `STATE_META` record — label + color for each state.
- `Category` and `Urgency` union types.

---

## 2. Service Layer (`lib/services/`)

Each service class wraps `fetch()` calls to the API routes and maps raw JSON into typed domain objects via private `to*` factory functions. This is the data-access abstraction — pages never call `fetch` directly.

### 2.1 `MarketplaceService.ts`
- `listRequests()` → `GET /api/requests` → `MarketplaceRequest[]`
- `postRequest(input)` → `POST /api/requests` (with `getAuthHeaders()`) → `MarketplaceRequest`
- `listItems()` → `GET /api/items` → `RentalItem[]`
- `findMatches(category)` → `GET /api/items?category=...` → `RentalItem[]`

A singleton instance `marketplaceService` is exported for convenience.

### 2.2 `RentalService.ts`
- `listContractsForUser(userId)` → `GET /api/rentals?userId=...` → `RentalContract[]`
- `requestRental(itemId, borrowerId, startDate, endDate)` → `POST /api/rentals` → `RentalContract` (throws `RentalNotOpenError` on 409)
- `advanceContract(contractId)` → `POST /api/rentals/{id}/advance` → `RentalContract`

### 2.3 `UserService.ts`
- `list()` → `GET /api/users` → `UserProfile[]`
- `get(id)` → `GET /api/users/{id}` → `UserProfile | undefined`

### 2.4 `AnalyticsService.ts`
- `getSnapshot()` → `GET /api/analytics` → `AnalyticsSnapshot`

The `AnalyticsSnapshot` interface (defined in this file) carries: `demandByCategory`, `activeContracts`, `verifiedUserRate`, `estimatedSavingsVsBuying`, `itemsKeptInCirculation`, `estimatedEwasteAvoidedKg`, `systemSummary`.

---

## 3. Supabase Client Strategy (`lib/supabase-*.ts`)

### 3.1 `lib/supabase-browser.ts` (client-side)
- Creates a singleton `supabaseBrowser` client from `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- `getAuthHeaders()` reads the current session and returns an `Authorization: Bearer <token>` header for API calls that need authentication.
- Exports `AuthIdentity` type.

### 3.2 `lib/supabase-server.ts` (server-side only)
- `createServerClient()` — uses the anon key, `autoRefreshToken: false`, `persistSession: false`. Used for public reads and for `auth.getUser(token)`.
- `createPrivilegedServerClient()` — uses `SUPABASE_SERVICE_ROLE_KEY`. Bypasses RLS. Used **only** in API route handlers for writes and RPC calls to `create_rental_request` / `advance_rental_contract`.
- `getAuthenticatedUser(req)` — extracts the Bearer token from the request header and calls `auth.getUser(token)` to verify the session. Returns `null` if absent or invalid.

The service-role key is never imported into browser code — it is only read in server-only modules.

---

## 4. API Validators (`lib/api-validators.ts`)

Reusable type guards and helpers used by every route handler:

| Export | Purpose |
|---|---|
| `CATEGORIES`, `URGENCIES`, `RENTAL_STATES` | Readonly tuples of allowed values |
| `isString(v)` | Non-empty string check |
| `isNumber(v)` | Finite, non-NaN number check |
| `isCategory(v)` | Validates against the category union |
| `isUrgency(v)` | Validates against the urgency union |
| `isRentalState(v)` | Validates against the rental state union |
| `isISODate(v)` | `YYYY-MM-DD` regex + `Date.parse` validity |
| `apiError(msg, status)` | Standard `NextResponse.json({ error }, { status })` |
| `sanitizeId(id)` | Strips everything except `[a-zA-Z0-9_-]` to prevent injection in path params / IDs |

---

## 5. Database Schema

Four public tables created in the first migration:

### `users`
| Column | Type | Notes |
|---|---|---|
| id | text PK | roll number |
| name | text | |
| email | text UNIQUE | |
| college_id | text | |
| department | text | |
| academic_year | integer | CHECK 1–8 |
| is_verified | boolean | default false |
| trust_score | real | CHECK 0–5 |

### `items`
| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| owner_id | text FK → users ON DELETE CASCADE | |
| title | text | |
| category | text CHECK enum | Textbooks, Lab Equipment, Electronics, Furniture, Other |
| daily_rate | numeric | CHECK >= 0 |
| security_deposit | numeric | CHECK >= 0 |
| replacement_cost | numeric | CHECK >= 0 |
| is_rent_to_own_available | boolean | |
| current_state | text CHECK enum | 6 rental states |

### `requests`
| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| requester_id | text FK → users | |
| idempotency_key | text UNIQUE NOT NULL | added in migration 5 |
| title | text | |
| category | text CHECK enum | |
| description | text | |
| duration_days | integer | CHECK 1–365 |
| max_budget_per_day | numeric | CHECK >= 0 |
| urgency | text CHECK enum | LOW, MEDIUM, HIGH, CRITICAL |
| created_at | timestamptz | default now() |
| offers_count | integer | CHECK >= 0 |

### `contracts`
| Column | Type | Notes |
|---|---|---|
| id | text PK | |
| item_id | text FK → items ON DELETE CASCADE | |
| borrower_id | text FK → users | |
| owner_id | text FK → users | |
| start_date | date | |
| end_date | date | CHECK end_date > start_date |
| agreed_daily_rate | numeric | CHECK >= 0 |
| deposit_amount | numeric | CHECK >= 0 |
| state | text CHECK enum | 6 rental states |
| e_signature_hash | text | nullable |

### `student_profiles` (added in migration 5)
| Column | Type | Notes |
|---|---|---|
| roll_number | text PK | |
| user_id | uuid UNIQUE FK → auth.users ON DELETE CASCADE | |
| college_id | text | CHECK length 2–80 |
| phone_number | text | CHECK length 7–25 |
| hostel_name | text | CHECK length 2–120 |
| full_name | text | CHECK length 2–120 |
| email | text | |
| created_at, updated_at | timestamptz | default now() |

---

## 6. Migrations (in order)

### Migration 1 — `20260913201408_create_college_rentals_schema.sql`
Creates the four base tables, enables RLS, adds permissive anon/authenticated policies (no-auth demo), and inserts seed data (5 users, 6 items, 5 requests, 3 contracts).

### Migration 2 — `20260913203704_seed_expanded_dummy_data.sql`
Adds 15 more users, 19 more items, 15 more requests, 7 more contracts — all with realistic Thapar Institute data. `ON CONFLICT (id) DO NOTHING` makes it idempotent.

### Migration 3 — `20261030164328_secure_public_writes_and_atomic_rentals.sql`
The security hardening migration:
- `REVOKE INSERT, UPDATE, DELETE` from `anon, authenticated` on all four tables; keeps `SELECT` public.
- Grants full CRUD to `service_role`.
- Creates `create_rental_request(p_item_id, p_borrower_id, p_start_date, p_end_date)` — SECURITY DEFINER, fixed `search_path`. Locks the item (`FOR UPDATE`), checks state is open, inserts a contract, updates the item state, all in one transaction.
- Creates `advance_rental_contract(p_contract_id)` — SECURITY DEFINER. Locks the contract, computes next state via SQL `CASE`, updates contract + item.
- Revokes public execute on both functions; grants only to `service_role`.

### Migration 4 — `20261030165802_tighten_marketplace_policies_and_constraints.sql`
- Drops the remaining anon INSERT/UPDATE/DELETE policies (defense-in-depth, matching the revoked grants).
- Adds `CHECK` constraints on all tables for academic year, trust score, non-negative money, duration, budget, offers count, and date ordering — all guarded by `IF NOT EXISTS` so they are idempotent.

### Migration 5 — `20261101181656_20261101090000_add_student_auth_profiles.sql`
- Creates `student_profiles` with real ownership RLS (`auth.uid() = user_id` per verb). `anon` gets no access.
- Creates `save_student_profile` SECURITY DEFINER function (callable by `authenticated`) that validates fields, upserts the profile, and mirrors a row into the public `users` table keyed by roll number.

### Migration 6 — `20261101183741_20261101193000_add_request_idempotency_key.sql`
- Adds `idempotency_key` column to `requests`, backfills existing rows with `'legacy-' || id`, sets it NOT NULL with a default of `gen_random_uuid()::text`.
- Creates a unique index `requests_idempotency_key_uidx` so concurrent writes with the same key are serialized.

---

## 7. SECURITY DEFINER Functions

| Function | Caller role | Purpose |
|---|---|---|
| `create_rental_request(item_id, borrower_id, start_date, end_date)` | `service_role` | Atomic: lock item → check open → insert contract → set item state to RENTAL_REQUESTED |
| `advance_rental_contract(contract_id)` | `service_role` | Atomic: lock contract → compute next state → update contract + item |
| `save_student_profile(roll, college_id, phone, hostel, full_name)` | `authenticated` | Validate → upsert profile → mirror into `users` |

All three use `LANGUAGE plpgsql SECURITY DEFINER SET search_path = public`. Public execute is revoked; only the intended role can call them.

---

## 8. RLS Policy Model (final state)

| Table | anon | authenticated | service_role |
|---|---|---|---|
| users | SELECT | SELECT | SELECT, INSERT, UPDATE, DELETE |
| items | SELECT | SELECT | SELECT, INSERT, UPDATE, DELETE |
| requests | SELECT | SELECT | SELECT, INSERT, UPDATE, DELETE |
| contracts | SELECT | SELECT | SELECT, INSERT, UPDATE, DELETE |
| student_profiles | (none) | own-row CRUD via `auth.uid()` | (via function) |

The browser (anon key) can read all marketplace data but cannot write anything directly. All writes flow through API route handlers that use the service-role key to call the SECURITY DEFINER functions. `student_profiles` is private to each authenticated student.


## Security and scale update

The latest migration removes fixed demo records, adds opaque public UUIDs to student rows, keeps roll numbers as internal foreign keys, revokes direct public-table reads, adds indexes for common category, recency, owner, and contract lookups, and installs a database aggregation function for analytics. Public API handlers return a small profile projection without email or college ID. Apply the migration before deploying code that depends on these permissions and fields.

The server-side API is the only public data access path after the migration. It validates the signed-in user and student profile before writes. Read endpoints send short shared-cache headers; analytics executes as one database aggregation instead of fetching full tables into a serverless function. This is a baseline for growth, not a capacity guarantee: production sizing, database connection pooling, distributed rate limits, monitoring, and load testing depend on the hosting and Supabase project configuration.
