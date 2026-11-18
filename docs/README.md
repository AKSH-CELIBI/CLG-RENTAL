# College Rentals — Complete Project Documentation

Campus-only **reverse marketplace** for short-term academic gear rentals. Instead of sellers listing items, **students broadcast what they need** ("I need a DSLR for 3 days"), and verified campus peers who own matching items respond with offers. Every rental moves through a 6-stage lifecycle. The platform is built with Next.js (App Router), React, TypeScript, Tailwind CSS, and Supabase (Postgres + Auth).

---

## Documentation Structure

| Folder / File | What it covers |
|---|---|
| [`docs/theory/`](./theory/README.md) | Theoretical knowledge: the reverse-marketplace domain, the OOP pillars (Encapsulation, Inheritance, Abstraction, Polymorphism) and how each appears in this codebase, the 6-state rental lifecycle, and platform security theory. |
| [`docs/frontend/`](./frontend/README.md) | Frontend: Next.js App Router pages, the AppShell layout, every React component (requests, rentals, analytics, auth, UI primitives, chatbot), theming, and design tokens. |
| [`docs/backend/`](./backend/README.md) | Backend: domain model classes, service layer, API route handlers, Supabase client strategy, input validation, database schema & migrations, RLS policies, and SECURITY DEFINER functions. |
| [`docs/api/`](./api/README.md) | API reference: every endpoint, method, request/response shape, status codes, and error cases. |
| [`docs/roadmap/`](./roadmap/README.md) | Detailed step-by-step build roadmap. Lists every code file in the order it was written, with the reasoning and code for each step. |

---

## Tech Stack at a Glance

| Layer | Technology |
|---|---|
| Framework | Next.js 14 (App Router) + React 18 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 3 + CSS custom properties (design tokens) |
| Icons | lucide-react |
| Database | Supabase Postgres (SQL migrations, RLS, SECURITY DEFINER functions) |
| Auth | Supabase email/password auth, `student_profiles` table, `onAuthStateChange` |
| Hosting | Netlify (`netlify.toml`) |

## Project File Tree

```
/home/project
├── app/
│   ├── (dashboard)/
│   │   ├── requests/page.tsx          # Marketplace requests page (home)
│   │   └── rentals/page.tsx           # Active rentals page
│   ├── analytics/page.tsx             # Platform analytics page
│   ├── api/
│   │   ├── analytics/route.ts
│   │   ├── items/route.ts
│   │   ├── rentals/route.ts
│   │   ├── rentals/[id]/advance/route.ts
│   │   ├── requests/route.ts
│   │   ├── users/route.ts
│   │   └── users/[id]/route.ts
│   ├── error.tsx                      # Global error boundary
│   ├── globals.css                    # Tailwind + design tokens + dark mode
│   ├── layout.tsx                     # Root layout (AuthProvider, theme script)
│   └── page.tsx                       # Home → renders RequestsPage
├── components/
│   ├── analytics/{KpiCard,DemandHeatmap,SustainabilitySummary}.tsx
│   ├── auth/{AuthProvider,AuthDialog}.tsx
│   ├── layout/nav.tsx                 # AppShell (header, sidebar, auth dialog, Chippu)
│   ├── rentals/{ContractCard,LifecycleProgressBar,RentalTabs}.tsx
│   ├── requests/{CategoryFilterList,MatchesPanel,RequestCard,RequestComposer}.tsx
│   └── ui/{Chippu,rto-calculator,state-badge,theme-toggle,trust-card}.tsx
├── lib/
│   ├── api-validators.ts              # Type guards + helpers for API routes
│   ├── mock-data.ts                   # Demo current-user fallback
│   ├── models/                        # OOP domain classes
│   │   ├── Describable.ts             # Interface (abstraction)
│   │   ├── MarketplaceRequest.ts
│   │   ├── RentalContract.ts
│   │   ├── RentalItem.ts
│   │   └── UserProfile.ts
│   ├── services/                      # Service layer (data access + mapping)
│   │   ├── AnalyticsService.ts
│   │   ├── MarketplaceService.ts
│   │   ├── RentalService.ts
│   │   └── UserService.ts
│   ├── types/marketplace.ts           # Enums, state order, metadata
│   ├── supabase-browser.ts            # Browser Supabase client + auth headers
│   └── supabase-server.ts             # Server clients (anon + service role)
├── supabase/migrations/               # 5 SQL migrations (schema → seed → security)
└── docs/                              # This documentation
```
