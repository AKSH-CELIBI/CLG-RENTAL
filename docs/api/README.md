# API Reference

All routes live under `app/api/` and use Next.js App Router route handlers (`export async function GET/POST`). Every route sets `export const dynamic = 'force-dynamic'` to prevent static caching. Responses are JSON. Errors follow `{ "error": string }` with an appropriate HTTP status.

Base URL: the same origin as the frontend (e.g. `http://localhost:3000` in dev).

---

## Requests

### `GET /api/requests`
List all marketplace requests, newest first.

- **Auth:** none (public read).
- **Response 200:** `MarketplaceRequestDTO[]`
- **Response 500:** `{ "error": "Failed to fetch requests" }`

```jsonc
// MarketplaceRequestDTO
{
  "id": "r1",
  "requesterId": "u4",
  "title": "Need a DSLR for photography club shoot",
  "category": "Electronics",
  "description": "Covering the annual cultural fest...",
  "durationDays": 3,
  "maxBudgetPerDay": 200,
  "urgency": "HIGH",
  "createdAt": "2026-09-02T10:15:00Z",
  "offersCount": 2
}
```

### `POST /api/requests`
Create a new request. Requires authentication and a completed student profile.

- **Auth:** Bearer token required (verified via `getAuthenticatedUser`). The requester is set from the student profile's roll number — not from the request body.
- **Headers:** `Authorization: Bearer <session>`, `Content-Type: application/json`
- **Body:**
  ```jsonc
  {
    "idempotencyKey": "uuid-string-16-to-100-chars",
    "title": "string (max 200)",
    "category": "Textbooks|Lab Equipment|Electronics|Furniture|Other",
    "description": "string (max 2000, optional)",
    "durationDays": 3,        // 1–365
    "maxBudgetPerDay": 50,    // >= 0
    "urgency": "LOW|MEDIUM|HIGH|CRITICAL"
  }
  ```
- **Response 201:** `MarketplaceRequestDTO`
- **Response 400:** invalid body / field validation error
- **Response 401:** `{ "error": "Sign in is required to post a request" }`
- **Response 409:** idempotency key already in use by a different requester
- **Response 422:** `{ "error": "Complete your student profile before posting" }`
- **Idempotency:** if the unique key already exists for the same requester, the original request is returned (200) instead of creating a duplicate.

---

## Items

### `GET /api/items`
List rental items, optionally filtered by category.

- **Auth:** none.
- **Query params:** `category` (optional, one of the 5 categories).
- **Response 200:** `RentalItemDTO[]`
- **Response 400:** `{ "error": "Invalid category" }`

```jsonc
// RentalItemDTO
{
  "id": "i1",
  "ownerId": "u3",
  "title": "Canon EOS 200D DSLR",
  "category": "Electronics",
  "dailyRate": 180,
  "securityDeposit": 3000,
  "replacementCost": 42000,
  "isRentToOwnAvailable": true,
  "currentState": "AVAILABLE"
}
```

---

## Rentals (Contracts)

### `GET /api/rentals?userId=<id>`
List contracts where the given user is either borrower or owner (deduplicated).

- **Auth:** none.
- **Query params:** `userId` (required, sanitized).
- **Response 200:** `RentalContractDTO[]`
- **Response 400:** missing or invalid `userId`

```jsonc
// RentalContractDTO
{
  "id": "c1",
  "itemId": "i2",
  "borrowerId": "u1",
  "ownerId": "u2",
  "startDate": "2026-09-01",
  "endDate": "2026-09-06",
  "agreedDailyRate": 40,
  "depositAmount": 500,
  "state": "CURRENTLY_RENTED",
  "eSignatureHash": "0x9f3a...c21"
}
```

### `POST /api/rentals`
Create a new rental contract on an open item. Uses the `create_rental_request` SECURITY DEFINER function for atomicity.

- **Auth:** none at the route level (the RPC uses the service role). The borrower ID comes from the request body.
- **Body:**
  ```jsonc
  {
    "itemId": "i1",
    "borrowerId": "u1",
    "startDate": "2026-09-10",   // YYYY-MM-DD
    "endDate": "2026-09-13"      // must be after startDate
  }
  ```
- **Response 201:** `RentalContractDTO`
- **Response 400:** validation error (missing field, bad date, end <= start)
- **Response 404:** `{ "error": "Item not found" }`
- **Response 409:** `{ "error": "Item is not open for new requests" }` or `"Item is no longer available"` (race condition — another caller reserved it first)

### `POST /api/rentals/{id}/advance`
Advance a contract to the next lifecycle stage. Uses `advance_rental_contract` SECURITY DEFINER function.

- **Auth:** none at the route level (service role).
- **Path param:** `id` (sanitized).
- **Response 200:** `RentalContractDTO` (the updated contract)
- **Response 404:** `{ "error": "Contract not found" }`
- **Response 409:** `{ "error": "Contract is already at its final stage" }` or `"Contract could not be advanced"`
- **Response 500:** `{ "error": "Contract has an invalid state" }`

---

## Users

### `GET /api/users`
List all users.

- **Auth:** none.
- **Response 200:** `UserProfileDTO[]`
- **Response 500:** `{ "error": "Failed to fetch users" }`

```jsonc
// UserProfileDTO
{
  "id": "u1",
  "name": "Aksh Mehta",
  "email": "aksh.mehta@thapar.edu",
  "collegeId": "TIET-3C31-041",
  "department": "Computer Science",
  "academicYear": 3,
  "isVerified": true,
  "trustScore": 4.8
}
```

### `GET /api/users/{id}`
Get a single user by id.

- **Auth:** none.
- **Path param:** `id` (sanitized).
- **Response 200:** `UserProfileDTO`
- **Response 404:** `{ "error": "User not found" }`

---

## Analytics

### `GET /api/analytics`
Compute a platform-wide snapshot. Fetches users, items, requests, and contracts in parallel, then derives metrics server-side.

- **Auth:** none.
- **Response 200:** `AnalyticsSnapshot`
- **Response 500:** `{ "error": "Failed to fetch analytics data" }`

```jsonc
// AnalyticsSnapshot
{
  "demandByCategory": { "Electronics": 8, "Textbooks": 4, ... },
  "activeContracts": 5,
  "verifiedUserRate": 0.75,
  "estimatedSavingsVsBuying": 125000,
  "itemsKeptInCirculation": 12,
  "estimatedEwasteAvoidedKg": 8.4,
  "systemSummary": "20 user(s) · 25 item(s) · 20 request(s) · 10 contract(s)"
}
```

### Computation notes
- **demandByCategory:** count of requests per category.
- **activeContracts:** contracts where `state = CURRENTLY_RENTED`.
- **verifiedUserRate:** `verifiedUsers / totalUsers`.
- **estimatedSavingsVsBuying:** for each contract, `max(0, replacementCost - rentalFee - deposit)`, summed.
- **itemsKeptInCirculation:** items where `current_state != AVAILABLE`.
- **estimatedEwasteAvoidedKg:** count of circulating Electronics + Lab Equipment items × 1.4 kg, rounded to 1 decimal.

---

## Status Code Summary

| Code | Meaning | When |
|---|---|---|
| 200 | OK | Successful GET, successful idempotent POST, successful advance |
| 201 | Created | New request or contract created |
| 400 | Bad Request | Validation failure (missing/invalid field) |
| 401 | Unauthorized | Missing or invalid auth token (POST /requests) |
| 404 | Not Found | Item/user/contract not found |
| 409 | Conflict | Item not open, contract at final stage, idempotency key collision |
| 422 | Unprocessable | Authenticated but no student profile |
| 500 | Server Error | Database error or unexpected failure |


## Current security and read behavior

The API requires a verified Supabase session and a completed student profile to create an item, create a request, create a rental, view a student's rentals, or advance a rental. For rental creation, the server derives the borrower from the session; a client-supplied borrower ID is ignored. The current student must be the owner or borrower whose role is next in the lifecycle before a stage can advance.

POST /api/items accepts title, category, dailyRate, securityDeposit, replacementCost, and optional isRentToOwnAvailable. It creates an AVAILABLE item owned by the authenticated student's profile. Marketplace and rental API responses use opaque public UUIDs; roll numbers, email addresses, college IDs, phone numbers, and hostel names are not returned by public endpoints. Public database roles cannot read users, items, requests, or contracts directly; API handlers use the server-only service role and return only required fields.

The marketplace read APIs use shared cache headers and stable indexes. Analytics are aggregated inside Postgres by get_marketplace_analytics(). Marketplace responses retain the full result set, subject to the Supabase project's configured API row limit.
