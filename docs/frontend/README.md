# Frontend Documentation

The frontend is a Next.js 14 App Router application. All interactive pages are client components (`'use client'`). The UI is styled with Tailwind CSS plus CSS custom-property design tokens, and supports light/dark themes.

---

## 1. App Router Pages

### 1.1 `app/layout.tsx` — Root layout

The root layout wraps every page in `<AuthProvider>` so any component can access the auth context via `useAuth()`. It injects a tiny inline script in `<head>` that reads `localStorage.theme` and adds the `dark` class **before paint**, preventing a flash of the wrong theme. `suppressHydrationWarning` on `<html>` avoids a hydration mismatch warning because of that script.

### 1.2 `app/page.tsx` — Home

Renders the Requests page directly:
```tsx
import RequestsPage from './(dashboard)/requests/page';
export default function Home() { return <RequestsPage />; }
```

### 1.3 `app/(dashboard)/requests/page.tsx` — Marketplace Requests (home)

The primary screen. Responsibilities:
- Loads requests, items, and users in parallel (`Promise.all`) on mount, then polls every 10 seconds for fresh data.
- Category filter sidebar + free-text search filter the request list (`useMemo`).
- "Post request" button: if the user is not signed in, opens the auth dialog; otherwise generates a fresh `idempotencyKey` (`crypto.randomUUID()`) and opens the `RequestComposer`.
- Selecting a request opens the `MatchesPanel`, which filters items by the selected request's category.
- Surfaces `loadError` and `submitError` in red callout banners.

### 1.4 `app/(dashboard)/rentals/page.tsx` — Active Rentals

Shows the signed-in (or demo) user's rental contracts split into **Borrowed** and **Hosted** tabs. Each `ContractCard` shows the item, counterparty, dates, rate/deposit, the 6-stage `LifecycleProgressBar`, and an "advance stage" button that calls `rentalService.advanceContract()`.

### 1.5 `app/analytics/page.tsx` — Platform Analytics

A faculty-facing dashboard. Loads an `AnalyticsSnapshot` from `/api/analytics` and renders four `KpiCard`s, a `DemandHeatmap`, and a `SustainabilitySummary`. Polls every 10 seconds.

### 1.6 `app/error.tsx` — Global error boundary

A friendly full-screen fallback ("College Rentals could not load") with a "Try again" button that calls `reset()`.

---

## 2. AppShell (`components/layout/nav.tsx`)

The shared layout chrome: a top header (logo, `ThemeToggle`, bell, avatar/sign-in button), a left sidebar with three nav links (Requests, Rentals, Analytics) that highlight on the active route, and the main content area. It mounts the `AuthDialog` and the `Chippu` chatbot widget. The avatar shows the signed-in user's initials, falling back to the demo user's initials.

---

## 3. Auth Components

### 3.1 `components/auth/AuthProvider.tsx`

A React context provider that wraps `supabaseBrowser.auth`:
- On mount, calls `getSession()` and subscribes to `onAuthStateChange`.
- Loads the `student_profiles` row for the signed-in user via `loadProfile()`.
- Exposes `signIn`, `signUp`, `signOut`, `saveProfile`, plus `session`, `profile`, and `loading` state.
- `saveProfile()` calls the `save_student_profile` RPC (SECURITY DEFINER) to upsert the student's private profile and mirror it into the public `users` table.
- Uses a `mounted` guard so async state updates after unmount are ignored (avoids the `onAuthStateChange` deadlock/setState-on-unmounted warning).

### 3.2 `components/auth/AuthDialog.tsx`

A modal with three modes — `signin`, `signup`, `profile`:
- **Not signed in:** email + password fields, toggle between sign in / create account.
- **Signed in, no profile:** roll number, college ID, phone, hostel, full name fields.
- **Signed in with profile:** a green confirmation banner + sign-out button.
- All feedback shown via an inline message banner; a `busy` state disables the submit button while a request is in flight.

---

## 4. Requests Components

### 4.1 `components/requests/CategoryFilterList.tsx`
Vertical list of category buttons ("All", "Textbooks", "Lab Equipment", "Electronics", "Furniture", "Other") plus a search input with a `Search` icon. Pure presentational component — calls `onChange`/`onQueryChange` callbacks.

### 4.2 `components/requests/RequestCard.tsx`
A clickable card for one `MarketplaceRequest`. Shows title, urgency badge (color-coded by `URGENCY_STYLE` map: LOW=slate, MEDIUM=amber, HIGH=orange, CRITICAL=rose), description (clamped to 2 lines), category/duration/budget, and requester first name + offer count. Hovering lifts the card slightly (`hover:-translate-y-0.5`). Uses `request.describe()` for the tooltip.

### 4.3 `components/requests/RequestComposer.tsx`
A modal form to draft a new request. Fields: title, category (select), duration (number), urgency (select), description (textarea), max budget per day (range slider 5–300). Emits a `RequestDraft` on submit. The "Broadcast to campus" button is disabled if the title is empty.

### 4.4 `components/requests/MatchesPanel.tsx`
Right-hand panel. When a request is selected, shows all items in the same category with their daily rate, deposit, and a `TrustCard` for the owner. Empty states for "no selection" and "no matches".

---

## 5. Rentals Components

### 5.1 `components/rentals/RentalTabs.tsx`
A segmented control toggling between "Borrowed" and "Hosted" with live counts. Pure presentational.

### 5.2 `components/rentals/ContractCard.tsx`
Shows one rental contract: item title, counterparty name, date range, rate/deposit, the `LifecycleProgressBar`, and a context-aware advance button. The button label changes per state via `NEXT_STEP_LABEL` (e.g., "Owner: accept request", "Borrower: confirm handover"). When the contract is `CURRENTLY_RENTED`, a secondary "Request extension" button appears (local UI state only). At the final stage, a "Cycle complete — deposit released" message replaces the buttons.

### 5.3 `components/rentals/LifecycleProgressBar.tsx`
A horizontal 6-dot progress indicator. Dots up to and including the current state are filled with the state color (from `STATE_META`); future dots are light gray. Connecting bars are colored when the stage is passed. Labels appear on `sm+` screens. Pure presentational, driven by `RENTAL_STATE_ORDER` and `STATE_META`.

---

## 6. Analytics Components

### 6.1 `components/analytics/KpiCard.tsx`
A small stat card: label, big value, optional hint. Pure presentational.

### 6.2 `components/analytics/DemandHeatmap.tsx`
Horizontal bar chart of request counts per category, sorted descending. Bar width is relative to the max count. Uses `--brand-campus` color.

### 6.3 `components/analytics/SustainabilitySummary.tsx`
Two highlighted tiles: estimated e-waste avoided (kg) and estimated savings vs buying new (₹, Indian locale formatting). Includes a disclaimer that these are illustrative estimates.

---

## 7. UI Primitives

### 7.1 `components/ui/theme-toggle.tsx`
A button that toggles `dark` class on `<html>` and persists to `localStorage.theme`. Shows `Moon` in light mode, `Sun` in dark mode. Initializes from `localStorage` on mount.

### 7.2 `components/ui/state-badge.tsx`
A colored pill showing a `RentalState` label and a dot. Colors come from `STATE_META`. Used to indicate rental status inline.

### 7.3 `components/ui/trust-card.tsx`
A compact identity card for a `UserProfile`: avatar initials, name, department + year, and a verified/unverified badge (`ShieldCheck` / `ShieldQuestion` icons). Uses `user.describe()` for the tooltip.

### 7.4 `components/ui/rto-calculator.tsx`
A rent-to-own equity calculator for a `RentalItem`. A month slider (1–24) drives `item.rentToOwnEquity(months)`; shows equity built (₹), percentage bar, retail buyout threshold, and a buyout button that enables when equity reaches 100%. Returns `null` if the item doesn't support rent-to-own.

### 7.5 `components/ui/Chippu.tsx`
A floating chatbot widget (bottom-left). A "CHIPPU" button toggles a chat panel. `answerFor()` does keyword matching against a small `ANSWERS` table to produce canned help responses about posting requests, renting items, and profiles. Messages are appended to a local `string[]` state.

---

## 8. Theming & Design Tokens

Defined in `app/globals.css` as CSS custom properties on `:root` and overridden under `.dark`:

| Token | Light | Dark |
|---|---|---|
| `--brand-campus` | `#1e3a8a` (deep blue) | `#60a5fa` |
| `--brand-accent` | `#0d9488` (teal) | `#2dd4bf` |
| `--state-pending` | `#d97706` | `#f59e0b` |
| `--state-approved` | `#2563eb` | `#60a5fa` |
| `--state-active` | `#7c3aed` | `#c4b5fd` |
| `--state-returned` | `#0d9488` | `#2dd4bf` |
| `--state-available` | `#16a34a` | `#4ade80` |
| `--bg-surface` | `#f8fafc` | `#0f172a` |
| `--text-main` | `#0f172a` | `#f1f5f9` |

A `dialog-in` keyframe animation (opacity + translateY + scale) is used by modals. Dark-mode overrides remap Tailwind's slate utilities (`.bg-white`, `.border-slate-200`, etc.) to dark slate values. `prefers-reduced-motion` disables animations and transitions. The font is Inter, set via Tailwind config and `globals.css`.

---

## 9. Data Flow Summary

```
User interaction (button click / form submit)
   │
   ▼
React page component (useState + useEffect)
   │
   ▼
Service class (MarketplaceService / RentalService / UserService / AnalyticsService)
   │  fetch('/api/...')
   ▼
Next.js API route handler (app/api/**/route.ts)
   │  supabase.rpc(...) or supabase.from(...).select(...)
   ▼
Supabase Postgres (tables + SECURITY DEFINER functions + RLS)
   │
   ▼
Raw row JSON → private to*() mapper → typed domain class instance
   │
   ▼
React state update → re-render
```

Every service maps raw database rows (snake_case) into typed class instances (camelCase) via the private `to*` factory functions, so the UI always works with rich domain objects that have methods (`describe()`, `isOpenForRequests()`, `advance()`, `rentToOwnEquity()`) rather than plain data.


### Chippu help desk and listing actions

Chippu now searches the marketplace request and item APIs, returns matching items with price and availability details, and links to filtered marketplace results. It routes users to requests, item listing, rentals, analytics, and account flows. Its conversation history retains the latest 12 exchanges in tab session storage so follow-up questions can refer to recent searches. This is a local retrieval helper; it does not call a generative AI model.

The marketplace page includes a student item listing form. Listing an item or broadcasting a request opens the sign-in/profile dialog when needed. Successful writes use the authenticated API route and are stored in the items or requests table.
