# Project memory

## Product intent & audience

- User is building a production-grade web application with Next.js.
- Current focus is refining an existing project through incremental "tweaks" rather than greenfield scaffolding.
- Intent is to publish/deploy the project to a GitHub repository.

## Brand personality & voice

- Not yet defined; user has not specified tone, brand, or audience-specific voice.

## Visual design & UX direction

- Stack inferred from template defaults: Next.js App Router, JSX, Tailwind CSS, shadcn/ui, React hooks, Lucide React icons.
- Design goal is production-quality, non-cookie-cutter pages (inferred from global instructions, not restated here).
- No specific palette, typography, or layout decisions captured yet.

## Decisions, constraints & rationale

- Framework: Next.js.
- UI dependencies limited to shadcn/ui and Lucide React unless explicitly requested; avoid installing additional UI/icon/theme packages.
- Client components using hooks (`useState`, `useEffect`) must include `"use client"` at top of file.
- Avoid hydration attribute mismatch warnings (e.g., `class`/`style` server-only extra attributes).
- **GitHub publishing:** Bolt cannot push to GitHub directly. User must connect GitHub via Bolt's interface or use export/version history options to publish changes.

## Open questions & assumptions

- Specific tweaks the user wants are not yet enumerated.
- GitHub repo name/owner not yet provided.
- Deployment target beyond GitHub (e.g., Vercel) is unknown.
- No branding, content, or feature scope captured yet.