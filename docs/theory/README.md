# Theoretical Knowledge

This document explains the domain concepts, the Object-Oriented Programming (OOP) pillars and how each one is applied in the College Rentals codebase, the rental lifecycle state machine, and the security theory behind the platform.

---

## 1. The Domain: A Campus Reverse Marketplace

### 1.1 What is a "reverse marketplace"?

In a **forward marketplace** (Amazon, eBay), sellers list products and buyers browse and purchase. In a **reverse marketplace**, the **buyer posts what they need** and the **seller responds with an offer**. Classic real-world examples: Priceline (travel), Thumbtack (services).

College Rentals applies this to **short-term academic gear rentals between verified students on the same campus**:

1. A student who needs something ("DSLR for 3 days", "drafting board for CAD submission") posts a **Request** with category, duration, max budget/day, and urgency.
2. Verified peers who own matching items see the request and can offer their item.
3. The borrower and owner enter a **Rental Contract** that moves through a 6-stage lifecycle.
4. Items can optionally be **Rent-to-Own**: each monthly payment builds equity toward owning the item outright.

### 1.2 Why a campus context?

- **Trust**: Students share an institutional email domain (`.edu`, `ac.in`) and a verified student profile (roll number, college ID, hostel). This lowers the risk of renting to a stranger.
- **Density**: Thousands of students in a small geographic area need the same categories of gear (textbooks, lab equipment, electronics, furniture) for overlapping academic cycles.
- **Sustainability**: Renting instead of buying keeps items in circulation and avoids e-waste — a metric the analytics page tracks.

### 1.3 The five entity types

| Entity | Represents | Key attributes |
|---|---|---|
| `UserProfile` | A student on campus | id, name, email, collegeId, department, academicYear, isVerified, trustScore |
| `RentalItem` | Something a student owns and lends out | id, ownerId, title, category, dailyRate, securityDeposit, replacementCost, isRentToOwnAvailable, currentState |
| `MarketplaceRequest` | A "wanted" broadcast ("I need X for N days") | id, requesterId, title, category, description, durationDays, maxBudgetPerDay, urgency, offersCount |
| `RentalContract` | An active agreement between borrower and owner | id, itemId, borrowerId, ownerId, startDate, endDate, agreedDailyRate, depositAmount, state, eSignatureHash |
| `StudentProfile` | Authenticated student's private details | rollNumber, userId, collegeId, phoneNumber, hostelName, fullName, email |

---

## 2. Object-Oriented Programming Pillars

The domain layer (`lib/models/`) is written as TypeScript classes and an interface. Each OOP pillar is demonstrated concretely.

### 2.1 Encapsulation

**Definition:** Bundling data (fields) and the behaviors that operate on that data into a single unit (class), and controlling access to the internal state.

**Where it appears:**

- `RentalContract` keeps its `state` field public but the `stateIndex` getter is **private** — external code cannot read the raw index, only the class's own methods use it:
  ```ts
  private get stateIndex(): number {
    return RENTAL_STATE_ORDER.indexOf(this.state);
  }
  ```
- `RentalContract.advance()` is the **only** sanctioned way to move a contract forward. It validates the current position and throws `InvalidStateTransitionError` if the contract is already at its final stage. The state mutation is encapsulated inside the method:
  ```ts
  advance(): RentalState {
    if (this.isAtFinalStage()) throw new InvalidStateTransitionError(...);
    this.state = RENTAL_STATE_ORDER[this.stateIndex + 1];
    return this.state;
  }
  ```
- `RentalItem` exposes `isOpenForRequests()` as a behavior rather than letting callers inspect `currentState` directly and re-derive the rule themselves.
- All model constructors use `public readonly id: string` — the id is readable but immutable after construction (a form of encapsulation via TypeScript's `readonly`).
- The server-side Supabase clients are encapsulated behind `createServerClient()` and `createPrivilegedServerClient()` factory functions; the service-role key is never exposed to the browser.

### 2.2 Inheritance

**Definition:** A subclass acquires the properties and behaviors of a parent class or interface.

**Where it appears:**

- `Describable` is an interface that defines a single contract: `describe(): string`.
- **All four domain classes implement it** — `RentalItem`, `RentalContract`, `MarketplaceRequest`, and `UserProfile` each `implements Describable` and provide a domain-specific `describe()` implementation. This is interface inheritance (subtyping):
  ```ts
  export interface Describable { describe(): string; }
  export class RentalItem implements Describable { ... describe() { return `${this.title} — ₹${this.dailyRate}/day...`; } }
  export class RentalContract implements Describable { ... describe() { return `Contract ${this.id}: ${this.state}...`; } }
  ```
- `InvalidStateTransitionError extends Error` — a custom error class that inherits all Error behavior (message, stack) while being distinguishable with `instanceof` for targeted handling.

### 2.3 Abstraction

**Definition:** Exposing only the essential operations and hiding the implementation details. The caller works with "what" an object does, not "how" it does it.

**Where it appears:**

- The `Describable` interface abstracts the concept of "something that can be described as a string" without coupling to any specific class. A component can accept a `Describable` and call `.describe()` without knowing whether it is a contract or a user.
- The `Service` classes abstract data access. `MarketplaceService.listRequests()` hides the `fetch('/api/requests')`, JSON parsing, and row-to-object mapping. The page component just calls `marketplaceService.listRequests()` and gets back `MarketplaceRequest[]`:
  ```ts
  const r = await marketplaceService.listRequests(); // returns MarketplaceRequest[]
  ```
- The API route handlers abstract the database: `create_rental_request` and `advance_rental_contract` are SECURITY DEFINER PL/pgSQL functions. The route handler calls `supabase.rpc('create_rental_request', {...})` and the entire atomic transaction (lock item → insert contract → update item state) is abstracted away.
- `RentalItem.rentToOwnEquity(months)` abstracts the equity calculation (`Math.min(monthlyRate * months, replacementCost)`) behind a single method call.

### 2.4 Polymorphism

**Definition:** The same operation can take different forms depending on the object that invokes it.

**Where it appears:**

- **Interface polymorphism**: Every `Describable` provides its own `describe()`. A generic renderer (e.g., a `title={entity.describe()}` attribute on a card) works for any of the four types without type checks:
  - `RentalItem.describe()` → `"Canon EOS 200D DSLR — ₹180/day, currently Open"`
  - `RentalContract.describe()` → `"Contract c1: CURRENTLY_RENTED, 2026-09-01 → 2026-09-06"`
  - `MarketplaceRequest.describe()` → `"Need a DSLR — needed for 3d, up to ₹200/day (HIGH)"`
  - `UserProfile.describe()` → `"Aksh Mehta — Computer Science, Year 3 (verified)"`
- **Ad-hoc polymorphism via overloading-style methods**: `RentalItem.isOpenForRequests()` returns a boolean derived differently from `RentalContract.isAtFinalStage()`, but callers treat both as "query the object's current status."
- The service layer maps raw database rows into typed class instances via private `to*` factory functions — the same `fetch().then(map)` shape polymorphically produces different typed arrays (`MarketplaceRequest[]`, `RentalContract[]`, `UserProfile[]`, `RentalItem[]`).

---

## 3. The Rental Lifecycle State Machine

The rental contract (and the linked item) moves through exactly six ordered states:

```
AVAILABLE → RENTAL_REQUESTED → APPROVED → CURRENTLY_RENTED → RETURNED → AVAILABLE_AGAIN
```

| State | Label | Who acts next | What it means |
|---|---|---|---|
| `AVAILABLE` | Open | A borrower | Item is listed and open for new requests |
| `RENTAL_REQUESTED` | Pending | The owner | A borrower has requested; owner must accept/decline |
| `APPROVED` | Accepted | The borrower | Owner accepted; awaiting physical handover |
| `CURRENTLY_RENTED` | Active | The borrower | Item is in the borrower's possession |
| `RETURNED` | In-Check | The owner | Borrower returned it; owner inspects condition |
| `AVAILABLE_AGAIN` | Open | A new borrower | Deposit released; item is back on the market |

### State machine rules (enforced in code and database)

1. **Forward-only**: transitions always go to the next state in `RENTAL_STATE_ORDER`. There is no "reject" or "cancel" transition in this implementation.
2. **Final stage is terminal**: `advance()` throws `InvalidStateTransitionError` when already at `AVAILABLE_AGAIN`.
3. **Atomicity**: the database `advance_rental_contract` function locks the contract row (`FOR UPDATE`), computes the next state via a SQL `CASE`, updates the contract **and** the linked item's `current_state` in the same transaction. Two concurrent advances cannot skip or duplicate a stage.
4. **Item gating**: `create_rental_request` only succeeds if the item's `current_state` is `AVAILABLE` or `AVAILABLE_AGAIN`. Any other state returns HTTP 409.
5. **Client + server agreement**: the TypeScript `RENTAL_STATE_ORDER` array and the SQL `CASE` statement encode the same order. The API route for `/advance` uses the TypeScript order to compute the index and validate "not final" before calling the RPC; the RPC enforces the same server-side.

---

## 4. Security Theory

### 4.1 Row-Level Security (RLS)

Every table has `ENABLE ROW LEVEL SECURITY`. The policy model evolved across migrations:

- **Initial (migration 1):** No-auth demo — `USING (true)` / `WITH CHECK (true)` for `anon, authenticated` on all CRUD. Data was intentionally public.
- **Hardening (migrations 3 & 4):** Direct `INSERT/UPDATE/DELETE` policies and grants were **revoked** from `anon` and `authenticated`. Only `SELECT` remained public. All writes now go through `SECURITY DEFINER` functions callable only by `service_role`.
- **Auth profiles (migration 5):** `student_profiles` uses real ownership policies: `auth.uid() = user_id` for SELECT, INSERT, UPDATE, DELETE — a student can only touch their own profile. `anon` gets no access at all.

### 4.2 SECURITY DEFINER functions

Three PL/pgSQL functions run with the **owner's** privileges (not the caller's):

| Function | Caller | What it does atomically |
|---|---|---|
| `create_rental_request` | `service_role` | Locks item, validates state, inserts contract, updates item state |
| `advance_rental_contract` | `service_role` | Locks contract, computes next state, updates contract + item |
| `save_student_profile` | `authenticated` | Validates fields, upserts profile, mirrors into `users` table |

Each function has a fixed `search_path = public` (prevents search-path injection) and `REVOKE EXECUTE FROM PUBLIC, anon` so only the intended role can call it.

### 4.3 Input validation boundaries

Validation happens at two layers:

1. **API route (TypeScript)**: `lib/api-validators.ts` provides type guards (`isString`, `isNumber`, `isCategory`, `isUrgency`, `isISODate`) and helpers (`sanitizeId` strips non-alphanumerics, `apiError` standardizes error responses). Every POST/GET checks inputs before touching the database.
2. **Database (SQL constraints)**: `CHECK` constraints on academic year (1–8), trust score (0–5), non-negative monetary values, duration (1–365), and `end_date > start_date`. These are defense-in-depth — even if a route handler is bypassed, the database rejects invalid data.

### 4.4 Idempotency

`requests.idempotency_key` is a unique, NOT NULL column with a unique index. A client generates a UUID per "post request" attempt and sends it with the POST. If the network fails and the client retries, the same key either returns the original request (same requester) or a 409 (different requester). This prevents duplicate requests from flaky networks without requiring a server-side session.

### 4.5 Service-role key isolation

The `SUPABASE_SERVICE_ROLE_KEY` is only ever read in `lib/supabase-server.ts` (server-only, never shipped to the browser). The browser client uses the anon key, which — thanks to RLS — can only read public data and call the authenticated profile function. No privileged mutation is reachable from client-side code.
