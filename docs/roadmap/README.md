# Build Roadmap — Step by Step

This roadmap reconstructs how the College Rentals project was built, file by file, in the order the code was written. Each step states the goal, the file created, and the full code. Follow these steps in order and you will reproduce the entire project.

> **Conventions:** TypeScript strict, Next.js 14 App Router, Tailwind CSS 3, lucide-react icons, Supabase for database + auth. All file paths are relative to `/home/project`.

---

## Phase 0 — Project Scaffolding & Config

### Step 0.1 — `package.json`

Define dependencies and scripts. Next 14, React 18, Tailwind, lucide-react, Supabase JS.

```json
{
  "name": "college-rentals",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start"
  },
  "dependencies": {
    "next": "14.2.35",
    "react": "18.3.1",
    "react-dom": "18.3.1",
    "lucide-react": "0.383.0",
    "@supabase/supabase-js": "2.45.4"
  },
  "devDependencies": {
    "typescript": "5.4.5",
    "@types/node": "20.12.12",
    "@types/react": "18.3.3",
    "@types/react-dom": "18.3.0",
    "autoprefixer": "10.4.19",
    "postcss": "10.4.38",
    "tailwindcss": "3.4.3"
  }
}
```

### Step 0.2 — `tsconfig.json`

Standard Next.js TypeScript config with `@/*` path alias pointing to the project root.

```json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

### Step 0.3 — `next.config.js`

Disable ESLint during builds (the project relies on TypeScript for type safety).

```js
/** @type {import('next').NextConfig} */
const nextConfig = { eslint: { ignoreDuringBuilds: true } };
module.exports = nextConfig;
```

### Step 0.4 — `postcss.config.js`

```js
module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };
```

### Step 0.5 — `tailwind.config.ts`

Content globs scan `app/` and `components/`. Inter is the sans font.

```ts
import type { Config } from 'tailwindcss';
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: { extend: { fontFamily: { sans: ['Inter', 'sans-serif'] } } },
  plugins: [],
};
export default config;
```

### Step 0.6 — `netlify.toml`

```toml
[build]
  command = "npm run build"
  publish = ".next"
```

### Step 0.7 — `.gitignore`

```
node_modules
.next
.env
```

---

## Phase 1 — Database Schema & Seed Data

### Step 1.1 — `supabase/migrations/20260913201408_create_college_rentals_schema.sql`

Create the four base tables (`users`, `items`, `requests`, `contracts`), enable RLS, add permissive anon/authenticated policies (no-auth demo), and insert seed data. Full SQL:

```sql
-- ========== USERS ==========
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  college_id text NOT NULL,
  department text NOT NULL,
  academic_year integer NOT NULL,
  is_verified boolean NOT NULL DEFAULT false,
  trust_score real NOT NULL DEFAULT 0
);
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_users" ON users;
CREATE POLICY "anon_select_users" ON users FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_users" ON users;
CREATE POLICY "anon_insert_users" ON users FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_users" ON users;
CREATE POLICY "anon_update_users" ON users FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_users" ON users;
CREATE POLICY "anon_delete_users" ON users FOR DELETE TO anon, authenticated USING (true);

-- ========== ITEMS ==========
CREATE TABLE IF NOT EXISTS items (
  id text PRIMARY KEY,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('Textbooks','Lab Equipment','Electronics','Furniture','Other')),
  daily_rate numeric NOT NULL DEFAULT 0,
  security_deposit numeric NOT NULL DEFAULT 0,
  replacement_cost numeric NOT NULL DEFAULT 0,
  is_rent_to_own_available boolean NOT NULL DEFAULT false,
  current_state text NOT NULL DEFAULT 'AVAILABLE' CHECK (current_state IN ('AVAILABLE','RENTAL_REQUESTED','APPROVED','CURRENTLY_RENTED','RETURNED','AVAILABLE_AGAIN'))
);
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_items" ON items;
CREATE POLICY "anon_select_items" ON items FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_items" ON items;
CREATE POLICY "anon_insert_items" ON items FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_items" ON items;
CREATE POLICY "anon_update_items" ON items FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_items" ON items;
CREATE POLICY "anon_delete_items" ON items FOR DELETE TO anon, authenticated USING (true);

-- ========== REQUESTS ==========
CREATE TABLE IF NOT EXISTS requests (
  id text PRIMARY KEY,
  requester_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL CHECK (category IN ('Textbooks','Lab Equipment','Electronics','Furniture','Other')),
  description text NOT NULL DEFAULT '',
  duration_days integer NOT NULL DEFAULT 1,
  max_budget_per_day numeric NOT NULL DEFAULT 0,
  urgency text NOT NULL DEFAULT 'MEDIUM' CHECK (urgency IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  created_at timestamptz NOT NULL DEFAULT now(),
  offers_count integer NOT NULL DEFAULT 0
);
ALTER TABLE requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_requests" ON requests;
CREATE POLICY "anon_select_requests" ON requests FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_requests" ON requests;
CREATE POLICY "anon_insert_requests" ON requests FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_requests" ON requests;
CREATE POLICY "anon_update_requests" ON requests FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_requests" ON requests;
CREATE POLICY "anon_delete_requests" ON requests FOR DELETE TO anon, authenticated USING (true);

-- ========== CONTRACTS ==========
CREATE TABLE IF NOT EXISTS contracts (
  id text PRIMARY KEY,
  item_id text NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  borrower_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  agreed_daily_rate numeric NOT NULL DEFAULT 0,
  deposit_amount numeric NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'RENTAL_REQUESTED' CHECK (state IN ('AVAILABLE','RENTAL_REQUESTED','APPROVED','CURRENTLY_RENTED','RETURNED','AVAILABLE_AGAIN')),
  e_signature_hash text
);
ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_select_contracts" ON contracts;
CREATE POLICY "anon_select_contracts" ON contracts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_contracts" ON contracts;
CREATE POLICY "anon_insert_contracts" ON contracts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_contracts" ON contracts;
CREATE POLICY "anon_update_contracts" ON contracts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_contracts" ON contracts;
CREATE POLICY "anon_delete_contracts" ON contracts FOR DELETE TO anon, authenticated USING (true);

-- ========== SEED DATA ==========
INSERT INTO users (id, name, email, college_id, department, academic_year, is_verified, trust_score) VALUES
  ('u1', 'Aksh Mehta', 'aksh.mehta@thapar.edu', 'TIET-3C31-041', 'Computer Science', 3, true, 4.8),
  ('u2', 'Priya Nair', 'priya.nair@thapar.edu', 'TIET-2B14-019', 'Electronics', 2, true, 4.6),
  ('u3', 'Rohan Sethi', 'rohan.sethi@thapar.edu', 'TIET-4M02-007', 'Mechanical', 4, true, 4.9),
  ('u4', 'Simran Kaur', 'simran.kaur@thapar.edu', 'TIET-1C09-088', 'Civil', 1, false, 0),
  ('u5', 'Devraj Malhotra', 'devraj.malhotra@thapar.edu', 'TIET-3E22-052', 'Electrical', 3, true, 4.4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO items (id, owner_id, title, category, daily_rate, security_deposit, replacement_cost, is_rent_to_own_available, current_state) VALUES
  ('i1', 'u3', 'Canon EOS 200D DSLR', 'Electronics', 180, 3000, 42000, true, 'AVAILABLE'),
  ('i2', 'u2', 'A1 Engineering Drawing Board', 'Lab Equipment', 40, 500, 2200, false, 'CURRENTLY_RENTED'),
  ('i3', 'u5', 'Casio fx-991ES Plus Calculator', 'Electronics', 15, 200, 950, true, 'AVAILABLE'),
  ('i4', 'u3', 'Chemistry Lab Coat (M)', 'Lab Equipment', 20, 150, 600, false, 'RENTAL_REQUESTED'),
  ('i5', 'u2', 'Thomas'' Calculus, 14th Ed.', 'Textbooks', 10, 100, 850, true, 'AVAILABLE'),
  ('i6', 'u5', 'Study Table Lamp + Chair Set', 'Furniture', 25, 400, 3200, false, 'RETURNED')
ON CONFLICT (id) DO NOTHING;

INSERT INTO requests (id, requester_id, title, category, description, duration_days, max_budget_per_day, urgency, created_at, offers_count) VALUES
  ('r1', 'u4', 'Need a DSLR for photography club shoot', 'Electronics', 'Covering the annual cultural fest for 3 days, need a camera with a decent zoom lens.', 3, 200, 'HIGH', '2026-09-02T10:15:00Z', 2),
  ('r2', 'u1', 'Drafting board for CAD submission', 'Lab Equipment', 'Semester-end drafting submission due Friday, need a full A1 board.', 4, 50, 'CRITICAL', '2026-09-03T08:40:00Z', 1),
  ('r3', 'u2', 'Scientific calculator for exam', 'Electronics', 'Lost mine before the mid-sem, just need it for one exam day.', 1, 20, 'CRITICAL', '2026-09-04T06:05:00Z', 0),
  ('r4', 'u5', 'Reference textbook, Thermodynamics', 'Textbooks', 'Need it for two weeks to finish assignment problems.', 14, 8, 'LOW', '2026-09-01T14:20:00Z', 3),
  ('r5', 'u4', 'Desk chair for hostel room', 'Furniture', 'Just moved in, need something for the rest of the semester.', 90, 15, 'MEDIUM', '2026-08-29T11:00:00Z', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO contracts (id, item_id, borrower_id, owner_id, start_date, end_date, agreed_daily_rate, deposit_amount, state, e_signature_hash) VALUES
  ('c1', 'i2', 'u1', 'u2', '2026-09-01', '2026-09-06', 40, 500, 'CURRENTLY_RENTED', '0x9f3a...c21'),
  ('c2', 'i4', 'u1', 'u3', '2026-09-05', '2026-09-08', 20, 150, 'RENTAL_REQUESTED', NULL),
  ('c3', 'i6', 'u1', 'u5', '2026-08-20', '2026-08-27', 25, 400, 'RETURNED', '0x4b1e...908')
ON CONFLICT (id) DO NOTHING;
```

### Step 1.2 — `supabase/migrations/20260913203704_seed_expanded_dummy_data.sql`

Insert 15 more users (u6–u20), 19 more items (i7–i25), 15 more requests (r6–r20), and 7 more contracts (c4–c10). All with `ON CONFLICT (id) DO NOTHING`. (Full SQL is in the migration file — 75 rows of realistic Thapar Institute data across CS, Electronics, Mechanical, Civil, Electrical departments.)

---

## Phase 2 — Shared Types & Domain Models (OOP layer)

### Step 2.1 — `lib/types/marketplace.ts`

The single source of truth for the rental state enum, the lifecycle order, state metadata, and category/urgency unions.

```ts
export enum RentalState {
  AVAILABLE = 'AVAILABLE',
  RENTAL_REQUESTED = 'RENTAL_REQUESTED',
  APPROVED = 'APPROVED',
  CURRENTLY_RENTED = 'CURRENTLY_RENTED',
  RETURNED = 'RETURNED',
  AVAILABLE_AGAIN = 'AVAILABLE_AGAIN',
}

export const RENTAL_STATE_ORDER: RentalState[] = [
  RentalState.AVAILABLE,
  RentalState.RENTAL_REQUESTED,
  RentalState.APPROVED,
  RentalState.CURRENTLY_RENTED,
  RentalState.RETURNED,
  RentalState.AVAILABLE_AGAIN,
];

export const STATE_META: Record<RentalState, { label: string; color: string }> = {
  [RentalState.AVAILABLE]: { label: 'Open', color: 'var(--state-available)' },
  [RentalState.RENTAL_REQUESTED]: { label: 'Pending', color: 'var(--state-pending)' },
  [RentalState.APPROVED]: { label: 'Accepted', color: 'var(--state-approved)' },
  [RentalState.CURRENTLY_RENTED]: { label: 'Active', color: 'var(--state-active)' },
  [RentalState.RETURNED]: { label: 'In-Check', color: 'var(--state-returned)' },
  [RentalState.AVAILABLE_AGAIN]: { label: 'Open', color: 'var(--state-available)' },
};

export type Category = 'Textbooks' | 'Lab Equipment' | 'Electronics' | 'Furniture' | 'Other';
export type Urgency = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
```

### Step 2.2 — `lib/models/Describable.ts`

The abstraction interface that all domain classes implement.

```ts
export interface Describable {
  describe(): string;
}
```

### Step 2.3 — `lib/models/UserProfile.ts`

```ts
import { Describable } from './Describable';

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

  get initials(): string {
    return this.name.split(' ').map((part) => part[0]).slice(0, 2).join('');
  }

  hasInstitutionalEmail(): boolean {
    return /\.(edu|ac\.in)$/i.test(this.email);
  }

  describe(): string {
    return `${this.name} — ${this.department}, Year ${this.academicYear}${this.isVerified ? ' (verified)' : ' (unverified)'}`;
  }
}
```

### Step 2.4 — `lib/models/RentalItem.ts`

```ts
import { Category, RentalState, STATE_META } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class RentalItem implements Describable {
  constructor(
    public readonly id: string,
    public ownerId: string,
    public title: string,
    public category: Category,
    public dailyRate: number,
    public securityDeposit: number,
    public replacementCost: number,
    public isRentToOwnAvailable: boolean,
    public currentState: RentalState,
  ) {}

  get stateLabel(): string { return STATE_META[this.currentState].label; }
  get stateColor(): string { return STATE_META[this.currentState].color; }

  isOpenForRequests(): boolean {
    return this.currentState === RentalState.AVAILABLE || this.currentState === RentalState.AVAILABLE_AGAIN;
  }

  monthlyRate(): number { return this.dailyRate * 30; }

  rentToOwnEquity(months: number): number {
    return Math.min(this.monthlyRate() * months, this.replacementCost);
  }

  describe(): string {
    return `${this.title} — ₹${this.dailyRate}/day, currently ${this.stateLabel}`;
  }
}
```

### Step 2.5 — `lib/models/RentalContract.ts`

```ts
import { RENTAL_STATE_ORDER, RentalState } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class InvalidStateTransitionError extends Error {}

export class RentalContract implements Describable {
  constructor(
    public readonly id: string,
    public itemId: string,
    public borrowerId: string,
    public ownerId: string,
    public startDate: string,
    public endDate: string,
    public agreedDailyRate: number,
    public depositAmount: number,
    public state: RentalState,
    public eSignatureHash: string = '',
  ) {}

  private get stateIndex(): number {
    return RENTAL_STATE_ORDER.indexOf(this.state);
  }

  isAtFinalStage(): boolean {
    return this.stateIndex === RENTAL_STATE_ORDER.length - 1;
  }

  advance(): RentalState {
    if (this.isAtFinalStage()) {
      throw new InvalidStateTransitionError(`Contract ${this.id} is already at its final stage (${this.state}).`);
    }
    this.state = RENTAL_STATE_ORDER[this.stateIndex + 1];
    return this.state;
  }

  durationDays(): number {
    return Math.max(1, Math.round((+new Date(this.endDate) - +new Date(this.startDate)) / 86_400_000));
  }

  totalRentalFee(): number {
    return this.durationDays() * this.agreedDailyRate;
  }

  describe(): string {
    return `Contract ${this.id}: ${this.state}, ${this.startDate} → ${this.endDate}`;
  }
}
```

### Step 2.6 — `lib/models/MarketplaceRequest.ts`

```ts
import { Category, Urgency } from '@/lib/types/marketplace';
import { Describable } from './Describable';

export class MarketplaceRequest implements Describable {
  constructor(
    public readonly id: string,
    public requesterId: string,
    public title: string,
    public category: Category,
    public description: string,
    public durationDays: number,
    public maxBudgetPerDay: number,
    public urgency: Urgency,
    public createdAt: string,
    public offersCount: number = 0,
  ) {}

  totalBudget(): number {
    return this.durationDays * this.maxBudgetPerDay;
  }

  describe(): string {
    return `${this.title} — needed for ${this.durationDays}d, up to ₹${this.maxBudgetPerDay}/day (${this.urgency})`;
  }
}
```

### Step 2.7 — `lib/mock-data.ts`

A demo current-user fallback for when the user is not signed in.

```ts
import { UserProfile } from './models/UserProfile';

export const CURRENT_USER = new UserProfile(
  'u1', 'Aksh Mehta', 'aksh.mehta@thapar.edu', 'TIET-3C31-041',
  'Computer Science', 3, true, 4.8,
);
```

---

## Phase 3 — Supabase Clients & API Validators

### Step 3.1 — `lib/supabase-browser.ts`

```ts
import { createClient, type Session, type User } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !key) throw new Error('Public database configuration is missing');

export const supabaseBrowser = createClient(url, key);

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabaseBrowser.auth.getSession();
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

export type AuthIdentity = { session: Session | null; user: User | null };
```

### Step 3.2 — `lib/supabase-server.ts`

```ts
import { createClient, type User } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';

function getSupabaseUrl() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new Error('Database URL is not configured');
  return url;
}

export function createServerClient() {
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new Error('Public database key is not configured');
  return createClient(getSupabaseUrl(), key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function getAuthenticatedUser(req: NextRequest): Promise<User | null> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const token = authorization.slice('Bearer '.length);
  const { data, error } = await createServerClient().auth.getUser(token);
  return error ? null : data.user;
}

export function createPrivilegedServerClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Server database key is not configured');
  return createClient(getSupabaseUrl(), key, { auth: { autoRefreshToken: false, persistSession: false } });
}
```

### Step 3.3 — `lib/api-validators.ts`

```ts
import { NextResponse } from 'next/server';

export const CATEGORIES = ['Textbooks', 'Lab Equipment', 'Electronics', 'Furniture', 'Other'] as const;
export const URGENCIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const RENTAL_STATES = ['AVAILABLE','RENTAL_REQUESTED','APPROVED','CURRENTLY_RENTED','RETURNED','AVAILABLE_AGAIN'] as const;

export function isString(v: unknown): v is string { return typeof v === 'string' && v.length > 0; }
export function isNumber(v: unknown): v is number { return typeof v === 'number' && !Number.isNaN(v) && Number.isFinite(v); }
export function isCategory(v: unknown): v is (typeof CATEGORIES)[number] { return typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v); }
export function isUrgency(v: unknown): v is (typeof URGENCIES)[number] { return typeof v === 'string' && (URGENCIES as readonly string[]).includes(v); }
export function isRentalState(v: unknown): v is (typeof RENTAL_STATES)[number] { return typeof v === 'string' && (RENTAL_STATES as readonly string[]).includes(v); }
export function isISODate(v: string): boolean { return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)); }
export function apiError(message: string, status: number) { return NextResponse.json({ error: message }, { status }); }
export function sanitizeId(id: string): string { return id.replace(/[^a-zA-Z0-9_-]/g, ''); }
```

---

## Phase 4 — Service Layer

### Step 4.1 — `lib/services/MarketplaceService.ts`

```ts
import { MarketplaceRequest } from '@/lib/models/MarketplaceRequest';
import { RentalItem } from '@/lib/models/RentalItem';
import { Category, RentalState } from '@/lib/types/marketplace';
import { getAuthHeaders } from '@/lib/supabase-browser';

function toMarketplaceRequest(data: Record<string, unknown>): MarketplaceRequest {
  return new MarketplaceRequest(
    data.id as string, data.requesterId as string, data.title as string,
    data.category as Category, data.description as string, data.durationDays as number,
    data.maxBudgetPerDay as number, data.urgency as MarketplaceRequest['urgency'],
    data.createdAt as string, data.offersCount as number,
  );
}

function toRentalItem(data: Record<string, unknown>): RentalItem {
  return new RentalItem(
    data.id as string, data.ownerId as string, data.title as string, data.category as Category,
    data.dailyRate as number, data.securityDeposit as number, data.replacementCost as number,
    data.isRentToOwnAvailable as boolean, data.currentState as RentalState,
  );
}

type NewRequestInput = {
  idempotencyKey: string; title: string; category: Category; description: string;
  durationDays: number; maxBudgetPerDay: number; urgency: MarketplaceRequest['urgency'];
};

export class MarketplaceService {
  async listRequests() {
    const res = await fetch('/api/requests');
    if (!res.ok) throw new Error('Failed to fetch requests');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toMarketplaceRequest);
  }
  async postRequest(input: NewRequestInput) {
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
      body: JSON.stringify({ ...input, idempotencyKey: input.idempotencyKey }),
    });
    if (!res.ok) throw new Error('Failed to post request');
    return toMarketplaceRequest(await res.json());
  }
  async listItems() {
    const res = await fetch('/api/items');
    if (!res.ok) throw new Error('Failed to fetch items');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalItem);
  }
  async findMatches(category: Category) {
    const res = await fetch(`/api/items?category=${encodeURIComponent(category)}`);
    if (!res.ok) throw new Error('Failed to fetch matching items');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalItem);
  }
}
export const marketplaceService = new MarketplaceService();
```

### Step 4.2 — `lib/services/RentalService.ts`

```ts
import { RentalContract } from '@/lib/models/RentalContract';
import { RentalState } from '@/lib/types/marketplace';

function toRentalContract(data: Record<string, unknown>): RentalContract {
  return new RentalContract(
    data.id as string, data.itemId as string, data.borrowerId as string, data.ownerId as string,
    data.startDate as string, data.endDate as string, data.agreedDailyRate as number,
    data.depositAmount as number, data.state as RentalState, (data.eSignatureHash as string) || '',
  );
}

export class RentalNotOpenError extends Error {}

export class RentalService {
  async listContractsForUser(userId: string) {
    const res = await fetch(`/api/rentals?userId=${encodeURIComponent(userId)}`);
    if (!res.ok) throw new Error('Failed to fetch contracts');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toRentalContract);
  }
  async requestRental(itemId: string, borrowerId: string, startDate: string, endDate: string) {
    const res = await fetch('/api/rentals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId, borrowerId, startDate, endDate }),
    });
    if (!res.ok) {
      const err = await res.json();
      if (res.status === 409) throw new RentalNotOpenError(err.error);
      throw new Error(err.error || 'Failed to create rental');
    }
    return toRentalContract(await res.json());
  }
  async advanceContract(contractId: string) {
    const res = await fetch(`/api/rentals/${encodeURIComponent(contractId)}/advance`, { method: 'POST' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to advance contract');
    }
    return toRentalContract(await res.json());
  }
}
export const rentalService = new RentalService();
```

### Step 4.3 — `lib/services/UserService.ts`

```ts
import { UserProfile } from '@/lib/models/UserProfile';

function toUserProfile(data: Record<string, unknown>): UserProfile {
  return new UserProfile(
    data.id as string, data.name as string, data.email as string, data.collegeId as string,
    data.department as string, data.academicYear as number, data.isVerified as boolean, data.trustScore as number,
  );
}

export class UserService {
  async list() {
    const res = await fetch('/api/users');
    if (!res.ok) throw new Error('Failed to fetch users');
    const data = await res.json();
    return (data as Record<string, unknown>[]).map(toUserProfile);
  }
  async get(id: string) {
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`);
    if (!res.ok) return undefined;
    return toUserProfile(await res.json());
  }
}
export const userService = new UserService();
```

### Step 4.4 — `lib/services/AnalyticsService.ts`

```ts
export interface AnalyticsSnapshot {
  demandByCategory: Record<string, number>;
  activeContracts: number;
  verifiedUserRate: number;
  estimatedSavingsVsBuying: number;
  itemsKeptInCirculation: number;
  estimatedEwasteAvoidedKg: number;
  systemSummary: string;
}

export class AnalyticsService {
  async getSnapshot(): Promise<AnalyticsSnapshot> {
    const res = await fetch('/api/analytics');
    if (!res.ok) throw new Error('Failed to fetch analytics');
    return (await res.json()) as AnalyticsSnapshot;
  }
}
export const analyticsService = new AnalyticsService();
```

---

## Phase 5 — API Route Handlers

### Step 5.1 — `app/api/requests/route.ts`

GET lists all requests; POST creates one (auth + profile required, idempotent). See full code in the backend doc and the source file — the POST handler validates the idempotency key (16–100 chars), title (max 200), category, duration (1–365), budget (>= 0), urgency, loads the student profile via the service-role client, and inserts. On unique-constraint violation (23505), it returns the original request if the requester matches.

### Step 5.2 — `app/api/items/route.ts`

GET lists items, optional `?category=` filter. Public read via the anon server client.

### Step 5.3 — `app/api/rentals/route.ts`

GET lists contracts for a user (borrower + owner, deduplicated). POST creates a rental via `create_rental_request` RPC — validates dates, checks item is open, calls the atomic function.

### Step 5.4 — `app/api/rentals/[id]/advance/route.ts`

POST advances a contract. Loads the contract, checks it is not at the final stage (using `RENTAL_STATE_ORDER`), then calls `advance_rental_contract` RPC.

### Step 5.5 — `app/api/users/route.ts` and `app/api/users/[id]/route.ts`

GET all users / GET one user by id. Public reads.

### Step 5.6 — `app/api/analytics/route.ts`

GET computes the full `AnalyticsSnapshot` by fetching all four tables in parallel and deriving metrics server-side.

> The complete source for every route is in the respective files under `app/api/` and is documented in [`docs/api/README.md`](../api/README.md) and [`docs/backend/README.md`](../backend/README.md).

---

## Phase 6 — Global Styles & Root Layout

### Step 6.1 — `app/globals.css`

Tailwind directives + CSS custom-property design tokens (light + dark) + `dialog-in` keyframe + dark-mode overrides for Tailwind slate utilities. Full code is in the file.

### Step 6.2 — `app/layout.tsx`

```tsx
import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/auth/AuthProvider';

export const metadata: Metadata = {
  title: 'College Rentals',
  description: 'Campus-only reverse marketplace for short-term academic gear rentals.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{localStorage.getItem('theme')==='dark'&&document.documentElement.classList.add('dark')}catch(e){}` }} />
      </head>
      <body><AuthProvider>{children}</AuthProvider></body>
    </html>
  );
}
```

### Step 6.3 — `app/error.tsx`

Global error boundary with a "Try again" button. Full code in the file.

### Step 6.4 — `app/page.tsx`

```tsx
import RequestsPage from './(dashboard)/requests/page';
export default function Home() { return <RequestsPage />; }
```

---

## Phase 7 — Auth Components

### Step 7.1 — `components/auth/AuthProvider.tsx`

React context wrapping Supabase auth. Exposes `session`, `profile`, `loading`, `signIn`, `signUp`, `signOut`, `saveProfile`. Uses `onAuthStateChange` with a mounted guard. `saveProfile` calls the `save_student_profile` RPC.

### Step 7.2 — `components/auth/AuthDialog.tsx`

Modal with signin / signup / profile modes. Full code in the file.

---

## Phase 8 — UI Primitives

### Step 8.1 — `components/ui/theme-toggle.tsx`
### Step 8.2 — `components/ui/state-badge.tsx`
### Step 8.3 — `components/ui/trust-card.tsx`
### Step 8.4 — `components/ui/rto-calculator.tsx`
### Step 8.5 — `components/ui/Chippu.tsx`

Each is a self-contained component. Full code in the respective files. They are documented in [`docs/frontend/README.md`](../frontend/README.md).

---

## Phase 9 — Layout & Feature Components

### Step 9.1 — `components/layout/nav.tsx` (AppShell)
### Step 9.2 — `components/requests/CategoryFilterList.tsx`
### Step 9.3 — `components/requests/RequestCard.tsx`
### Step 9.4 — `components/requests/RequestComposer.tsx`
### Step 9.5 — `components/requests/MatchesPanel.tsx`
### Step 9.6 — `components/rentals/RentalTabs.tsx`
### Step 9.7 — `components/rentals/LifecycleProgressBar.tsx`
### Step 9.8 — `components/rentals/ContractCard.tsx`
### Step 9.9 — `components/analytics/KpiCard.tsx`
### Step 9.10 — `components/analytics/DemandHeatmap.tsx`
### Step 9.11 — `components/analytics/SustainabilitySummary.tsx`

Full code for each is in the source files, documented in [`docs/frontend/README.md`](../frontend/README.md).

---

## Phase 10 — Dashboard Pages

### Step 10.1 — `app/(dashboard)/requests/page.tsx`
### Step 10.2 — `app/(dashboard)/rentals/page.tsx`
### Step 10.3 — `app/analytics/page.tsx`

Each page loads data via the service layer on mount, polls every 10 seconds, and renders the feature components inside `AppShell`. Full code in the files.

---

## Phase 11 — Security Hardening Migrations

### Step 11.1 — `supabase/migrations/20261030164328_secure_public_writes_and_atomic_rentals.sql`

Revokes direct writes from anon/authenticated, creates the two SECURITY DEFINER functions (`create_rental_request`, `advance_rental_contract`), and restricts their execution to `service_role`.

### Step 11.2 — `supabase/migrations/20261030165802_tighten_marketplace_policies_and_constraints.sql`

Drops the remaining write policies and adds CHECK constraints on all tables.

---

## Phase 12 — Auth & Idempotency Migrations

### Step 12.1 — `supabase/migrations/20261101181656_20261101090000_add_student_auth_profiles.sql`

Creates `student_profiles` with ownership RLS and the `save_student_profile` SECURITY DEFINER function.

### Step 12.2 — `supabase/migrations/20261101183741_20261101193000_add_request_idempotency_key.sql`

Adds `idempotency_key` to `requests`, backfills, sets NOT NULL, creates unique index.

---

## Summary of Build Order

| Phase | Files | Purpose |
|---|---|---|
| 0 | package.json, tsconfig, next.config, postcss, tailwind, netlify, .gitignore | Project scaffold |
| 1 | 2 SQL migrations | Schema + seed data |
| 2 | types/marketplace, 5 model classes, mock-data | OOP domain layer |
| 3 | supabase-browser, supabase-server, api-validators | Infrastructure |
| 4 | 4 service classes | Data-access abstraction |
| 5 | 7 API route files | Server endpoints |
| 6 | globals.css, layout, error, page | App shell + styles |
| 7 | AuthProvider, AuthDialog | Authentication UI |
| 8 | 5 UI primitives | Reusable widgets |
| 9 | nav + 10 feature components | Feature UI |
| 10 | 3 dashboard pages | Page composition |
| 11 | 2 security migrations | RLS hardening + atomic functions |
| 12 | 2 auth/idempotency migrations | Student profiles + safe retries |

Every file follows OOP principles: the domain models encapsulate state and behavior, implement the `Describable` abstraction (interface inheritance), and expose polymorphic `describe()` methods. The service layer abstracts data access. The database enforces invariants that the classes mirror on the client.
