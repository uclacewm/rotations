# CEWM Rotations

One site that combines the GitHub preceptor page and the Claude "CEWM Rotation Planner" artifact. Built with React, TypeScript and Vite, with tests (Vitest and Playwright), hosted on GitHub Pages, with Supabase as the backend.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [docs/ROADMAP.md](docs/ROADMAP.md) for what's next.

| Page | URL (after deploy) | Who | Sign-in |
|---|---|---|---|
| Preceptor availability | `https://uclacewm.github.io/rotations/` | Preceptors set their weekly AM/PM availability and leave notes | None (pick your name) |
| Rotation planner | `https://uclacewm.github.io/rotations/#/planner` | Rotation coordinator | Supabase email + password; the account must be in `rot_coordinators` |

## Hosting: no server needed

The build is static files, which **GitHub Pages hosts for free**. Supabase is the backend: Postgres, its auto-generated REST API, Auth, Row Level Security and Realtime. Browsers talk to it directly. You'd only add server code (a Supabase Edge Function) if the app later needs a secret key, for example to send emails automatically or call an AI API.

## What's React and what isn't (yet)

| Part | Status |
|---|---|
| Preceptor page | React (`src/pages/PreceptorPage.tsx`) |
| Planner sign-in, navigation, top bar | React (`src/pages/PlannerPage.tsx`) |
| Planner → Provider Availability (editable, shared with preceptors) | React (`src/components/ProviderGridPanel.tsx`) |
| Planner → Notes & Changes (preceptor notes + recent edits) | React (`src/components/NotesPanel.tsx`) |
| Planner → Planning, Visiting, Faculty Leave, Rotators, Draft Schedule, Weekly Email, Rotator Emails, Rules | **Legacy** artifact code in `public/legacy/`, shown inside the React shell in one embedded frame. Port these one panel at a time. |

To port a legacy panel: move its logic into `src/lib/` with unit tests, build the panel component, switch its entry in `PANELS` (`src/pages/PlannerPage.tsx`) from `'legacy'` to `'react'`, and add a Playwright check.

## Shared data

| Data | Where |
|---|---|
| Provider base template (days, half-days, locations, preferred slots, do-not-schedule dates) | `src/data/providers.json`, one copy. `npm run gen:legacy` writes `public/legacy/js/providers-data.js` from it (runs before `dev` and `build`). |
| Availability edits (preceptors and coordinator) | Supabase `overrides`, key `Name\|\|Location\|day\|am` |
| Preceptor notes | Supabase `notes` |
| Coordinator-added providers | Supabase `rot_docs` → `kv/ewm_custom_providers` (public) |
| Rotators, approved schedules, tasks, faculty leave, eval-sent dates | Supabase `rot_docs` (coordinators only) |
| Master rotator list, Cherng map, draft schedules | Supabase `rot_docs` → `private/seed`. **Never in the repo**: GitHub Pages files are public. |

## Develop

Requires Node 24.15+ (or 26).

```bash
npm install
npm run dev          # http://localhost:5173/rotations/
npm test             # unit + component tests (Vitest)
npm run test:e2e     # browser tests (Playwright, desktop + phone; builds first)
npm run typecheck
npm run build        # → dist/
```

The tests never touch the live database: unit tests mock `src/lib/api.ts`, and the browser tests intercept every Supabase request (`tests/e2e/mock-supabase.ts`).

`SHOTS=1 npx playwright test screenshots.spec.ts` saves screenshots of every screen (light and dark, desktop and phone) to `test-results/shots/`.

## Deploy

`.github/workflows/ci.yml` runs typecheck, unit tests and browser tests on every push and pull request. On `main`, if everything passes, it publishes `dist/` to GitHub Pages.

One-time setup in the GitHub repo: **Settings → Pages → Source: GitHub Actions**.

## Supabase setup (once)

1. Run `supabase/migrations/20261126000000_rotations_shared.sql` (SQL editor or `supabase db push`). It's additive: it creates `rot_coordinators`, `rot_docs` and `rot_is_coordinator()`, plus two extra read/delete policies on `notes`.
2. Run `private/load-seed.sql` (git-ignored; contains rotator names and emails).
3. For each coordinator: create a user under Authentication → Users, then
   `insert into rot_coordinators(email) values ('someone@mednet.ucla.edu');`

## Layout

```
src/data/providers.json        provider template (single source)
src/lib/providers.ts           types, keys, blocked dates
src/lib/availability.ts        pure availability logic (unit-tested)
src/lib/api.ts                 every Supabase call
src/lib/useAvailability.ts     load + batched save hook
src/pages/                     PreceptorPage, PlannerPage
src/components/                ProviderGridPanel, NotesPanel, Toast
public/legacy/                 legacy planner panels (embedded)
tests/unit/                    Vitest
tests/e2e/                     Playwright
docs/legacy/                   the original GitHub preceptor page, for reference
supabase/migrations/           database changes
private/                       git-ignored seed data
```

## Known limits

- Anyone with the preceptor link can write `overrides` (same as before), so a preceptor could change someone else's availability. Fixing that needs preceptor sign-in.
- The legacy planner's "Reset grid" button is hidden: availability is shared, so a reset would wipe preceptors' own entries.
- `@supabase/supabase-js` makes up most of the 500 kB main bundle. Fine for now; it can be split later.
