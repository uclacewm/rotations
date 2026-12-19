# CEWM Rotations

One site that combines the GitHub preceptor page and the Claude "CEWM Rotation Planner" artifact. Built with React, TypeScript and Vite, with tests (Vitest and Playwright), hosted on GitHub Pages, with Supabase as the backend.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together and [docs/ROADMAP.md](docs/ROADMAP.md) for what's next.

| Page | URL (after deploy) | Who | Sign-in |
|---|---|---|---|
| Preceptor availability | `https://uclacewm.github.io/rotations/` | Preceptors pick their name, set their own weekly AM/PM availability, confirm it is current, and leave notes | None (pick your name) |
| Rotation planner | `https://uclacewm.github.io/rotations/#/planner` | Rotation coordinator | Supabase email + password; the account must be in `rot_coordinators` |
| Cherng Scholars | `https://uclacewm.github.io/rotations/#/cherngscholars` | Cherng Scholars: workshops, case reviews and each scholar's clinic days as initials (no names) | None |

## Hosting: no server needed

The build is static files, which **GitHub Pages hosts for free**. Supabase is the backend: Postgres, its auto-generated REST API, Auth and Row Level Security. Browsers talk to it directly. You'd only add server code (a Supabase Edge Function) if the app later needs a secret key, for example to send emails automatically or call an AI API.

## Planner panels

Everything is React. The planner shell (sign-in, navigation, top bar) is `src/pages/PlannerPage.tsx`; each panel is a component in `src/components/`:

| Panel | Component | Logic |
|---|---|---|
| Home (to do, happening this week, coming up, evaluations to send) | `HomePanel` with `TaskList`, `EvaluationsList` | `src/lib/home.ts`, `tasks.ts`, `evaluations.ts`, `recordings.ts` |
| Availability (week view, usual week, leave, preceptor notes) | `AvailabilityPanel` with `UsualWeekGrid`, `LeaveSection`, `NotesSection` | `src/lib/availabilityWeek.ts`, `availability.ts`, `leave.ts`, `pdfText.ts` |
| Rotators | `RotatorsPanel` | `src/lib/rotatorList.ts`, `rotators.ts` |
| Visiting Onboarding | `VisitingPanel` | `src/lib/visiting.ts`, steps in `src/data/visiting.ts` |
| Draft Schedule | `DraftSchedulePanel` | `src/lib/schedule.ts`, `schedulePrint.ts`, rules data in `src/data/scheduling.ts` |
| Weekly Email | `WeeklyEmailPanel` | `src/lib/weekly.ts` |
| Rotator Emails | `RotatorEmailsPanel` | `src/lib/rotatorEmails.ts` |
| Academic Day & Case Conferences | `AcademicDayPanel` | `src/lib/cherngSessions.ts`, `recordings.ts` |
| Cherng Scholars (sessions, training hours, attendance) | `CherngScholarsPanel` with `TrainingHoursPanel` | `src/lib/cherngSessions.ts`, `scholars.ts`, `trainingHours.ts`, `cherngSchedule.ts` |
| Guide (Rules & Guide) | `RulesGuidePanel` | `src/data/guide.tsx` |

To add a panel: put its logic in `src/lib/` with unit tests, build the component, add it to `PANELS`, and add a Playwright check. The original planner artifact (`public/legacy/`) was removed once every panel was ported; it is in git history before commit b78e92c.

## Shared data

| Data | Where |
|---|---|
| Provider base template (days, half-days, locations, preferred slots, do-not-schedule dates) | `src/data/providers.json`, one copy. |
| Availability edits (preceptors and coordinator) | Supabase `overrides`, key `Name\|\|Location\|day\|am` |
| Preceptor notes | Supabase `notes` |
| "My availability is correct" stamps | Supabase `rot_preceptor_confirmations` (name → confirmed_at) |
| Coordinator-added providers | Supabase `rot_docs` → `kv/ewm_custom_providers` (public) |
| Rotators, approved schedules, task checkmarks, faculty leave, eval-sent dates, visiting onboarding, Box folders, clinic pagers, Cherng attendance | Supabase `rot_docs` (coordinators only) |
| Cherng sessions and Academic Day talks; the public scholar calendar | Supabase `rot_docs` → `public/cherng_sessions`, `public/scholar_calendar` (public, initials only) |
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
src/data/                      other static data: scheduling rules, didactics, holidays, contacts, clinics, scholars, visiting steps, guide
src/lib/providers.ts           types, keys, blocked dates
src/lib/availability.ts        pure availability logic (unit-tested)
src/lib/api.ts                 every Supabase call
src/lib/useAvailability.ts     load + batched save hook
src/lib/                       planner logic: home, tasks, leave, rotators, schedule, weekly, emails, visiting, Cherng sessions
src/pages/                     PreceptorPage, PlannerPage, ScholarsPage
src/components/                one component per planner panel, plus Dialog, Toast, WeekCalendar
tests/unit/                    Vitest
tests/e2e/                     Playwright
docs/legacy/                   the original GitHub preceptor page, for reference
supabase/migrations/           database changes
private/                       git-ignored seed data
```

## Known limits

- Anyone with the preceptor link can write `overrides` (same as before), so a preceptor could change someone else's availability. Fixing that needs preceptor sign-in.
- There is no "Reset grid" button: availability is shared, so a reset would wipe preceptors' own entries.
- `@supabase/supabase-js` makes up most of the 500 kB main bundle. Fine for now; it can be split later.
