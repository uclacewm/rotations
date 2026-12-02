# CLAUDE.md

Guidance for Claude Code in this repo. `README.md` has the full setup, data map and deploy notes; read it for anything not covered here.

## What this is

CEWM (UCLA Center for East-West Medicine) rotations site: a static React 19 + TypeScript + Vite app on GitHub Pages, with Supabase (Postgres, Auth, RLS, Realtime) as the only backend. Browsers talk to Supabase directly; there is no server code.

- `#/` → Preceptor availability page (`src/pages/PreceptorPage.tsx`), no sign-in.
- `#/planner` → Rotation planner (`src/pages/PlannerPage.tsx`), Supabase email sign-in; user must be in `rot_coordinators`.
- Hash routing (`HashRouter`) is deliberate: GitHub Pages has no rewrites. Vite `base` is `/rotations/`.

## Commands

```bash
npm run dev          # http://localhost:5173/rotations/ (runs gen:legacy first)
npm test             # Vitest unit/component tests (tests/unit)
npm run test:e2e     # Playwright, desktop + phone, against a production build on :4173
npm run typecheck
npm run build        # tsc + vite build → dist/ (runs gen:legacy first)
npx vitest run tests/unit/availability.test.ts   # single unit file
npx playwright test planner.spec.ts --project=desktop   # single e2e file/project
```

CI (`.github/workflows/ci.yml`) runs typecheck → unit → e2e on every push/PR, and deploys `dist/` to Pages on `main` only after tests pass. Pushing to `main` publishes the live site.

## Architecture notes

- **All Supabase calls go through `src/lib/api.ts`.** Don't call `supabase` from components. RLS (`supabase/migrations/`) decides access; the anon key in `api.ts` and `public/legacy/js/config.js` is public by design.
- **Pure logic lives in `src/lib/`** (e.g. `availability.ts`) and is unit-tested; `useAvailability.ts` handles loading and batched saves.
- **Provider template has one source: `src/data/providers.json`.** `scripts/gen-legacy-providers.mjs` generates `public/legacy/js/providers-data.js` from it. Never hand-edit the generated file; edit the JSON and run `npm run gen:legacy` (commit both). Provider notes shown under the preceptor grid are in `src/data/providerNotes.ts`.
- Availability override keys are `Name||Location|day|half`, where half is `am` or `pm` (see `overrideKey` / `src/lib/providers.ts`); changing a provider's name or location orphans existing overrides in Supabase.
- **Hybrid planner:** panels in `PANELS` (`src/pages/PlannerPage.tsx`) are `kind: 'react'` or `kind: 'legacy'`. Legacy panels are the original artifact code in `public/legacy/` (large plain JS, `planner-app.js`), shown in one embedded frame and sharing the auth storage key `cewm-rotations-auth`. To port one: move logic to `src/lib/` with unit tests, build the component, flip its `kind` to `'react'`, add a Playwright check.
- `docs/legacy/` is the old preceptor page, kept for reference only.

## Tests

- Tests never hit the live database: unit tests mock `src/lib/api.ts`; e2e tests intercept all Supabase requests via `tests/e2e/mock-supabase.ts`. Keep it that way when adding tests.
- `SHOTS=1 npx playwright test screenshots.spec.ts` writes light/dark, desktop/phone screenshots to `test-results/shots/`.

## Data and privacy rules

- **Never commit rotator names, emails, or schedules.** The repo and Pages output are public. That data lives in Supabase (`rot_docs`, `private/seed`) and the git-ignored `private/` folder (`load-seed.sql`, `seed.json`). Don't copy anything from `private/` into tracked files.
- Database changes go in a new timestamped file under `supabase/migrations/`; keep them additive (the tables `overrides` and `notes` are shared with live preceptor use).
- The legacy "Reset grid" button stays hidden: availability is shared, so a reset would wipe preceptors' entries.
