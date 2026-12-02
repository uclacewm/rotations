# Architecture

How the CEWM rotations site is put together. For setup and commands see `README.md`; for repo rules see `CLAUDE.md`.

## Overview

A static single-page app on GitHub Pages. Supabase is the only backend: browsers call it directly with the public anon key, and Row Level Security (RLS) decides what each visitor can read or write. There is no server code.

```mermaid
flowchart LR
  subgraph Browser
    P["Preceptor page<br/>#/"]
    S["Planner shell<br/>#/planner (React)"]
    L["Legacy panels<br/>iframe: legacy/planner.html"]
    S -- "showPanel / rotReloadOverrides" --> L
    L -- "postMessage rot-legacy-ready" --> S
  end
  GH["GitHub Pages<br/>static dist/"] --> Browser
  subgraph Supabase
    A["Auth<br/>email + password"]
    O[("overrides")]
    N[("notes")]
    D[("rot_docs")]
    C[("rot_coordinators")]
    R["Realtime"]
  end
  P -- "anon: read/write" --> O
  P -- "anon: insert" --> N
  S --> A
  S -- "coordinator" --> O & N
  L -- "coordinator" --> D & O
  D -. changes .-> R -.-> L
  C -. "rot_is_coordinator()" .-> D
```

## Pages and routing

| Route | Component | Sign-in |
|---|---|---|
| `#/` | `src/pages/PreceptorPage.tsx` | None. Preceptors pick their name. |
| `#/planner` | `src/pages/PlannerPage.tsx` (lazy-loaded) | Supabase email + password, then `rot_is_coordinator()` must be true. |

`HashRouter` is used because GitHub Pages can't rewrite deep links to `index.html`. Vite `base` is `/rotations/` (override with `VITE_BASE`).

## Code layers

```
src/data/        static data: providers.json (template), providerNotes.ts
src/lib/         providers.ts      types, override keys, blocked dates
                 availability.ts   pure logic: slot precedence, sorting, cycling, change text
                 api.ts            every Supabase call (the only file that imports supabase-js)
                 useAvailability.ts  load + pending edits + debounced batch save
src/components/  ProviderGridPanel, NotesPanel, Toast
src/pages/       PreceptorPage, PlannerPage
public/legacy/   original artifact planner, served as-is
```

Rules: components never call Supabase directly; logic that can be pure goes in `src/lib/` with unit tests.

## Provider availability model

- **Template:** `src/data/providers.json`, the provider schedule from the clinic's availability PDF: for each weekday, which provider works at which location, AM/PM, preferred half-days, tier (`md`, `fellow`, `lac`), plus "do not schedule until" dates.
- **Overrides:** Supabase `overrides`, one row per changed half-day, key `Name||Location|day|half` (`half` is `am` or `pm`), with `avail` and `pref`.
- **Effective value** (`getSlot` in `availability.ts`): unsaved local edit → saved override → template → off. "Preferred" counts only when the slot is available.
- Providers that exist only as overrides (added by a coordinator) still show up in both pages and in the legacy planner's provider options.
- Renaming a provider or location in the template orphans its overrides, because the key contains both.

The legacy planner reads the same template through `public/legacy/js/providers-data.js`, which `scripts/gen-legacy-providers.mjs` generates from the JSON before every `dev` and `build`.

## Planner: React shell + legacy panels

The planner started as a ~7,300-line Claude artifact (`public/legacy/js/planner-app.js`). Instead of rewriting it at once, the React shell hosts it:

- `PANELS` in `PlannerPage.tsx` lists every panel with `kind: 'react' | 'legacy'`.
- React panels: Provider Availability, Notes & Changes.
- Legacy panels: Planning, Visiting Rotators, Faculty Leave, Rotators, Draft Schedule, Weekly Email, Rotator Emails, Rules & Guide. They all run in **one persistent iframe** (`legacy/planner.html?embed=1`), so switching panels doesn't reload it. The shell calls `window.showPanel(id)` inside the frame; embed mode hides the legacy nav and top bar.
- Both sides share the Supabase auth session through the same localStorage key, `cewm-rotations-auth`, so one sign-in covers both.
- After a grid edit in React, the shell calls `window.rotReloadOverrides()` so legacy panels see it.

### Legacy storage bridge (`public/legacy/js/bootstrap.js`)

The artifact was written against `claude.use('db')` and `localStorage`. `bootstrap.js` replaces both with Supabase, so `planner-app.js` runs mostly unchanged:

| Artifact used | Now stored in |
|---|---|
| `claude.use('db')` collections | `rot_docs` (`collection`, `id`, `data`), kept fresh by Realtime plus a 60 s poll |
| `localStorage.ewm_grid_overrides` | `overrides` table |
| `localStorage.ewm_faculty_leave`, `ewm_eval_sent` | `rot_docs` `kv/…`, coordinators only |
| `localStorage.ewm_custom_providers` | `rot_docs` `kv/…`, `is_public` (preceptor page reads it) |
| Hard-coded rotator list, Cherng map, draft schedules, Cherng cards | `rot_docs` `private/seed`, coordinators only |

## Database

Migrations live in `supabase/migrations/` and are additive: `overrides` and `notes` predate this repo and are used live.

| Object | Purpose | Access (RLS) |
|---|---|---|
| `overrides` | Availability edits | anon and signed-in: read, insert, update |
| `notes` | Preceptor notes | anon: insert. Coordinators: read, delete (plus existing admin policies) |
| `rot_docs` | Planner document store (`jsonb`), stamped with `updated_at` / `updated_by` by trigger | Everyone reads `is_public` rows. Coordinators read and write everything. |
| `rot_coordinators` | Coordinator emails (lower-case) | A signed-in user sees only their own row |
| `rot_is_coordinator()` | `security definer` check of the JWT email against `rot_coordinators` | Executable by anon and authenticated; `rot_docs`' read policy calls it for every visitor |

The Supabase project is shared with other apps (tables with other prefixes); this repo only touches the objects above.

## Privacy boundary

The repo and the Pages output are public. Rotator names, emails and schedules exist only in Supabase (`rot_docs`, coordinators only) and in the git-ignored `private/` folder used to load the seed. The anon key in `api.ts` and `public/legacy/js/config.js` is public by design; RLS is what protects data.

## Testing and delivery

- **Unit / component (Vitest, jsdom):** `tests/unit/`, with `src/lib/api.ts` mocked.
- **Browser (Playwright):** `tests/e2e/`, desktop and Pixel 7, against `vite preview` on port 4173. `mock-supabase.ts` intercepts auth, REST and Realtime, so no test touches the live database.
- **CI:** `.github/workflows/ci.yml` on Node 24: typecheck → unit → e2e on every push and PR. On `main`, if all pass, `dist/` is deployed to GitHub Pages.

## Known trade-offs

- The preceptor page has no sign-in, so anyone with the link can change any provider's availability (same as the original page).
- The legacy planner is untyped and untested; its behaviour is covered only by the shell-level Playwright checks.
- `@supabase/supabase-js` makes up most of the ~500 kB main bundle.
- The legacy "Reset grid" button is hidden, because a reset would wipe preceptors' shared entries.
