# Architecture

How the CEWM rotations site is put together. For setup and commands see `README.md`; for repo rules see `CLAUDE.md`.

## Overview

A static single-page app on GitHub Pages. Supabase is the only backend: browsers call it directly with the public anon key, and Row Level Security (RLS) decides what each visitor can read or write. There is no server code.

```mermaid
flowchart LR
  subgraph Browser
    P["Preceptor page<br/>#/"]
    S["Planner<br/>#/planner (React)"]
    SC["Cherng Scholars<br/>#/cherngscholars"]
  end
  GH["GitHub Pages<br/>static dist/"] --> Browser
  subgraph Supabase
    A["Auth<br/>email + password"]
    O[("overrides")]
    N[("notes")]
    D[("rot_docs")]
    C[("rot_coordinators")]
  end
  P -- "anon: read/write" --> O
  P -- "anon: insert" --> N
  S --> A
  S -- "coordinator" --> O & N & D
  SC -- "anon: read public rows" --> D
  C -. "rot_is_coordinator()" .-> D
```

## Pages and routing

| Route | Component | Sign-in |
|---|---|---|
| `#/` | `src/pages/PreceptorPage.tsx` | None. Preceptors pick their name. |
| `#/planner` | `src/pages/PlannerPage.tsx` (lazy-loaded) | Supabase email + password, then `rot_is_coordinator()` must be true. |
| `#/cherngscholars` (`#/scholars` redirects) | `src/pages/ScholarsPage.tsx` | None. Reads only public `rot_docs` rows; scholars appear as initials. |

`HashRouter` is used because GitHub Pages can't rewrite deep links to `index.html`. Vite `base` is `/rotations/` (override with `VITE_BASE`).

## Code layers

```
src/data/        static data: providers.json (template), providerNotes.ts, scheduling.ts (scheduling
                 rules), didactics.ts, holidays.ts, contacts.ts, clinics.ts, scholars.ts,
                 visiting.ts (onboarding steps), guide.tsx
src/lib/         providers.ts      types, override keys, blocked dates
                 availability.ts   pure logic: slot precedence, sorting, cycling, change text
                 api.ts            every Supabase call (the only file that imports supabase-js)
                 useAvailability.ts  load + pending edits + debounced batch save
                 home.ts, tasks.ts, evaluations.ts, recordings.ts, rotators.ts, rotatorList.ts,
                 visiting.ts, leave.ts, schedule.ts, scheduleRules.ts, schedulePrint.ts, weekly.ts,
                 rotatorEmails.ts, cherngSessions.ts, cherngSchedule.ts, scholars.ts,
                 trainingHours.ts, invites.ts   planner logic, one module per panel area
                 useRotatorData.ts, useTaskState.ts, useVisitingInfo.ts, useBoxFolders.ts,
                 useCherngCohorts.ts   planner data hooks
src/components/  one component per planner panel, plus Dialog, Toast, WeekCalendar
src/pages/       PreceptorPage, PlannerPage, ScholarsPage
```

Rules: components never call Supabase directly; logic that can be pure goes in `src/lib/` with unit tests.

## Provider availability model

- **Template:** `src/data/providers.json`, the provider schedule from the clinic's availability PDF: for each weekday, which provider works at which location, AM/PM, preferred half-days, tier (`md`, `fellow`, `lac`), plus "do not schedule until" dates.
- **Overrides:** Supabase `overrides`, one row per changed half-day, key `Name||Location|day|half` (`half` is `am` or `pm`), with `avail` and `pref`.
- **Effective value** (`getSlot` in `availability.ts`): unsaved local edit → saved override → template → off. "Preferred" counts only when the slot is available.
- Providers that exist only as overrides (added by a coordinator) still show up in both pages and in the Draft Schedule's provider options.
- Renaming a provider or location in the template orphans its overrides, because the key contains both.

## Planner

`PANELS` in `PlannerPage.tsx` lists every panel; each is a React component that loads its own data through `src/lib/api.ts` when opened (there is no live sync between coordinators; reopening a panel reloads it). The planner started as a ~7,300-line Claude artifact that the React shell hosted in an iframe while panels were ported one at a time; it was removed once all were ported (see git history before commit b78e92c).

Planner data in Supabase:

| Data | Stored in |
|---|---|
| Rotators added or edited in the planner; deletions | `rot_docs` `rotators/<id>`, `rotator_tombstones/<id>` |
| Draft and approved schedules (approved updates are saved as `<key>-vN`); deletions | `rot_docs` `approved_schedules/<key>`, `schedule_tombstones/<key>` |
| Task checkmarks (Home, onboarding steps, Box uploads as `rec-<session id>`) | `rot_docs` `task_state/<taskId>` |
| Visiting onboarding: waiting / not needed marks, Box folder links, notes | `rot_docs` `kv/visiting_onboarding`, coordinators only |
| Box folders for Zoom recordings, inpatient consult pagers, Cherng attendance | `rot_docs` `kv/box_folders`, `kv/clinic_pagers`, `kv/cherng_missed`, coordinators only |
| Cherng workshops, case reviews and Academic Day talks, by program year | `rot_docs` `public/cherng_sessions`, `is_public` |
| Public scholar calendar (initials and approved clinic dates) | `rot_docs` `public/scholar_calendar`, `is_public` |
| Faculty leave, eval-sent dates | `rot_docs` `kv/ewm_faculty_leave`, `kv/ewm_eval_sent`, coordinators only |
| Coordinator-added providers | `rot_docs` `kv/ewm_custom_providers`, `is_public` (preceptor page reads it) |
| Master rotator list, Cherng map, seeded draft schedules, Cherng tables | `rot_docs` `private/seed`, coordinators only |

Drafts that the old planner kept only in a browser (`localStorage` key `cewm-sched-history`) are still read and merged into the saved-schedule list.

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

The repo and the Pages output are public. Rotator names, emails and schedules exist only in Supabase (`rot_docs`, coordinators only) and in the git-ignored `private/` folder used to load the seed. The anon key in `api.ts` is public by design; RLS is what protects data.

## Testing and delivery

- **Unit / component (Vitest, jsdom):** `tests/unit/`, with `src/lib/api.ts` mocked.
- **Browser (Playwright):** `tests/e2e/`, desktop and Pixel 7, against `vite preview` on port 4173. `mock-supabase.ts` intercepts auth, REST and Realtime, so no test touches the live database.
- **CI:** `.github/workflows/ci.yml` on Node 24: typecheck → unit → e2e on every push and PR. On `main`, if all pass, `dist/` is deployed to GitHub Pages.

## Known trade-offs

- The preceptor page has no sign-in, so anyone with the link can change any provider's availability (same as the original page).
- `@supabase/supabase-js` makes up most of the ~500 kB main bundle.
- There is no "Reset grid" button, because a reset would wipe preceptors' shared entries.
