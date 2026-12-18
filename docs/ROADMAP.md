# Roadmap

What's done and what's next. Ordered by priority within each stage; no dates are set. See `ARCHITECTURE.md` for how the pieces fit.

## Done: v0.1 (combined app)

- [x] One React + TypeScript + Vite app combining the GitHub preceptor page and the Claude planner artifact
- [x] Provider template in one file (`src/data/providers.json`), shared by React and legacy code
- [x] Supabase schema: `rot_docs`, `rot_coordinators`, `rot_is_coordinator()`, grants, coordinator access to `notes`
- [x] Private rotator data moved out of code into `rot_docs` `private/seed`
- [x] Planner sign-in with Supabase Auth, replacing the old password modal
- [x] Provider Availability and Notes & Changes panels rebuilt in React
- [x] Unit tests (Vitest) and browser tests (Playwright, desktop + phone)
- [x] CI that tests every push and deploys `main` to GitHub Pages

## Now: go live

- [ ] Push to GitHub and confirm the first Actions run passes
- [ ] Check the live site: `https://uclacewm.github.io/rotations/` and `#/planner`
- [ ] Turn on Supabase Auth "leaked password protection"
- [ ] Tell preceptors the link is unchanged; tell coordinators to sign in with email and password

## Next: port legacy panels to React

Each port: move logic into `src/lib/` with unit tests → build the component → flip its `kind` in `PANELS` to `'react'` → add a Playwright check. Suggested order, smallest and most self-contained first:

- [x] Rules & Guide (static content)
- [x] Rotator Emails (welcome and evaluation-reminder templates)
- [x] Weekly Email (draft built from availability, which is already in React)
- [x] Faculty Leave (monthly leave upload)
- [x] Rotators (MS4s, fellows, residents, Cherng scholars)
- [x] Visiting Rotators (onboarding tracker; now Visiting Onboarding, built from the approved onboarding procedure)
- [x] Planning (upcoming tasks by week; now Home)
- [x] Draft Schedule (build and approve; the largest and most rule-heavy)
- [x] Remove `public/legacy/`, the iframe and the storage bridge once nothing uses them

## Added after the port

- [x] Home: to do, happening this week, coming up, and evaluations to send
- [x] Academic Day & Case Conferences (Zoom talks open to everyone), with Zoom → Box recording reminders
- [x] Cherng Scholars: sessions, training hours and attendance, plus the public `#/cherngscholars` page (initials only)
- [x] Visiting Onboarding: steps with status, how-to, GME notes and date warnings

## Then: UI design review from first principles

Once all legacy code is ported, apply first-principles UI design rules across the app, going over each section one at a time.

- [ ] Agree on the first-principles UI design rules the app should follow
- [ ] Review and revise each section against them (preceptor page, then each planner panel)

## Later: improvements

- [ ] **Preceptor sign-in** (e.g. Supabase magic link) so preceptors can only edit their own availability; then tighten `overrides` RLS
- [ ] **Typed `rot_docs` shapes**: TypeScript types and validation per collection, replacing free-form `jsonb` access
- [ ] **Edit history**: keep old values of `overrides` (audit table) so changes can be undone
- [ ] **Automatic emails**: send weekly and rotator emails from a Supabase Edge Function instead of copy-paste (needs a mail provider and a secret key, so it can't run in the browser)
- [ ] **Smaller bundle**: split `supabase-js` and the planner into separate chunks
- [ ] **Generated database types** (`supabase gen types`) for `api.ts`
- [ ] **Migration check in CI**: apply `supabase/migrations/` to a throwaway database on each PR

## Open questions

- Who else besides the current coordinator should be in `rot_coordinators`?
- Should preceptors keep editing without sign-in, or is sign-in acceptable to them?
- Which mail service (if any) is allowed for automatic emails from UCLA addresses?
