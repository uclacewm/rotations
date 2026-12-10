// Cherng Scholar schedule: a year of session dates (July–June), built, checked and
// approved like the other Draft Schedule tabs. On approval the sessions are also
// written to the scholar's record (`preassigned`), which the weekly email, the week
// overview and other rotators' rule checks read. Pure functions only.
import { buildRows, restoreRows, type GridRow } from './schedule';
import { sessionDates, type DateSession, type ISODate, type Preassigned, type Rotator, type SchedEntry } from './rotators';

/** Cherng scholars are a one-year program ending June 30 unless a later last day is set. */
export function cherngDefaultEnd(start: ISODate): ISODate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return '';
  const y = +start.slice(0, 4), m = +start.slice(5, 7);
  return `${m >= 7 ? y + 1 : y}-06-30`;
}

/** Saved-schedule key for a scholar's year (one schedule per scholar). */
export const cherngKey = (r: Rotator) => `${r.id}-${r.start || 'cherng'}`;

/** A saved entry that belongs to the Cherng tab. */
export const isCherngEntry = (h: SchedEntry) => h.rotatorType === 'cherng';

/**
 * The key a scholar's schedule is saved under: the one already in use for this scholar
 * (newest), so changing the start date on the Rotators page doesn't detach the saved
 * drafts and versions; a new key only for a scholar with nothing saved yet.
 */
export function cherngKeyIn(history: SchedEntry[], r: Rotator): string {
  const mine = history.filter(h => isCherngEntry(h) && String(h.rotatorId) === String(r.id) && h.key)
    .sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
  return mine.length ? mine[0].key!.replace(/-v\d+$/, '') : cherngKey(r);
}

const isWeekday = (iso: ISODate) => { const d = new Date(iso + 'T00:00:00').getDay(); return d >= 1 && d <= 5; };
const OUT = new Set(['__out__', '__locked__', '__conflict__', '__blocked__', 'Online Curriculum']);
const clean = (v?: string) => (v && !OUT.has(v) ? v : '');

/**
 * Scholar rows. A scholar's own AM/PM providers say which halves a session covers, so the
 * rotator-wide "AM only / PM only" settings (session field, per-date sessions, notes) don't
 * lock a half here. Blocked dates still apply.
 */
function scholarRows(r: Rotator, dates: ISODate[]): GridRow[] {
  return buildRows(r, dates.map(date => ({ date, week: null }))).map(row => ({ ...row, lockAM: false, lockPM: false }));
}

function rowFor(r: Rotator, date: ISODate): GridRow {
  return scholarRows(r, [date])[0];
}

/**
 * The scholar's grid: dates from the newest saved schedule, else from the record's
 * pre-assigned sessions, with their providers filled in. A half saved as locked by an
 * earlier version falls back to the record's provider for that date.
 */
function savedOrPreassignedRows(r: Rotator, entry?: SchedEntry): GridRow[] {
  const pre = (r.preassigned as Record<ISODate, Preassigned> | undefined) ?? {};
  const grid = entry?.resGrid || entry?.ms4Grid;
  if (grid?.length) {
    const dates = [...new Set(grid.map(g => g.date).filter(isWeekday))].sort();
    const locked = new Map(grid.map(g => [g.date, g]));
    return restoreRows(scholarRows(r, dates), entry, 'res').map(row => {
      const g = locked.get(row.date), p = pre[row.date];
      if (row.type !== 'clinical' || !g || !p) return row;
      return {
        ...row,
        ...(g.am === '__locked__' && !row.am ? { am: clean(p.am), amLoc: p.amLoc || undefined } : {}),
        ...(g.pm === '__locked__' && !row.pm ? { pm: clean(p.pm), pmLoc: p.pmLoc || undefined } : {}),
      };
    });
  }
  const dates = Object.keys(pre).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && isWeekday(d)).sort();
  return scholarRows(r, dates).map(row => {
    if (row.type !== 'clinical') return row;
    const p = pre[row.date] ?? {};
    return { ...row, am: clean(p.am), pm: clean(p.pm), amLoc: clean(p.am) ? p.amLoc || undefined : undefined, pmLoc: clean(p.pm) ? p.pmLoc || undefined : undefined };
  });
}

/**
 * The scholar's grid, kept in step with the Session dates on the Rotators page: a listed date
 * that isn't on the grid is added (unassigned), and a grid date no longer listed is dropped
 * unless a preceptor is already on it. With no Session dates, the grid is left as saved.
 */
export function cherngRows(r: Rotator, entry?: SchedEntry): GridRow[] {
  const rows = savedOrPreassignedRows(r, entry);
  const listed = (sessionDates(r) ?? []).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && isWeekday(d));
  if (!listed.length) return rows;
  const want = new Set(listed);
  const assigned = (row: GridRow) => !!clean(row.am) || !!clean(row.pm);
  const kept = rows.filter(row => want.has(row.date) || assigned(row));
  const have = new Set(kept.map(row => row.date));
  const added = listed.filter(d => !have.has(d)).map(d => rowFor(r, d));
  return [...kept, ...added].sort((a, b) => a.date.localeCompare(b.date));
}

/** The grid's dates as Session dates for the Rotators page ("AM"/"PM" when only one half has a preceptor). */
export function sessionsFromRows(rows: GridRow[]): DateSession[] {
  return rows.map(row => {
    const am = !!clean(row.am), pm = !!clean(row.pm);
    return { date: row.date, session: am && !pm ? 'AM' : pm && !am ? 'PM' : '' };
  });
}

/** True when the record's Session dates already match the grid. */
export function sameSessions(r: Rotator, sessions: DateSession[]): boolean {
  const norm = (l: DateSession[]) => JSON.stringify([...l].map(x => [x.date, (x.session || '').toUpperCase()]).sort());
  const current = r.dateSessions?.length ? r.dateSessions : (r.dates ?? []).map(date => ({ date, session: '' }));
  return norm(current) === norm(sessions);
}

export type DateProblem = 'invalid' | 'weekend' | 'duplicate' | 'outside';
export const DATE_PROBLEM_TEXT: Record<DateProblem, string> = {
  invalid: 'Pick a date first.',
  weekend: 'Clinic sessions are on weekdays. Pick a Monday–Friday date.',
  duplicate: 'That date is already on the schedule.',
  outside: "That date is outside the scholar's start and last day.",
};

function dateProblem(rows: GridRow[], r: Rotator, date: ISODate, ignore = -1): DateProblem | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'invalid';
  if (!isWeekday(date)) return 'weekend';
  if (rows.some((x, j) => j !== ignore && x.date === date)) return 'duplicate';
  if ((r.start && date < r.start) || (r.end && date > r.end)) return 'outside';
  return null;
}

const sorted = (rows: GridRow[]) => [...rows].sort((a, b) => a.date.localeCompare(b.date));

/** Adds an empty session date (kept in date order). */
export function addCherngDate(rows: GridRow[], r: Rotator, date: ISODate): { rows: GridRow[]; problem: DateProblem | null } {
  const problem = dateProblem(rows, r, date);
  return problem ? { rows, problem } : { rows: sorted([...rows, rowFor(r, date)]), problem: null };
}

/**
 * Moves a session to another date, keeping its providers. The providers are then
 * checked again for the new date (rule checks and dropdown).
 */
export function moveCherngDate(rows: GridRow[], i: number, r: Rotator, date: ISODate): { rows: GridRow[]; problem: DateProblem | null } {
  const problem = dateProblem(rows, r, date, i);
  if (problem) return { rows, problem };
  const old = rows[i];
  const base = rowFor(r, date);
  const moved = base.type === 'clinical' && old.type === 'clinical' ? { ...base, am: old.am, pm: old.pm, amLoc: old.amLoc, pmLoc: old.pmLoc } : base;
  return { rows: sorted([...rows.filter((_, j) => j !== i), moved]), problem: null };
}

export function removeCherngDate(rows: GridRow[], i: number): GridRow[] {
  return rows.filter((_, j) => j !== i);
}

/** Session dates where neither half has a provider (warned about before approving). */
export function emptyCherngDates(rows: GridRow[]): ISODate[] {
  return rows.filter(r => r.type === 'clinical' && !clean(r.am) && !clean(r.pm)).map(r => r.date);
}

/** The approved sessions as the record's `preassigned` field (date → am/pm). */
export function preassignedFromRows(rows: GridRow[]): Record<ISODate, Preassigned> {
  const out: Record<ISODate, Preassigned> = {};
  for (const r of rows) {
    if (r.type !== 'clinical') continue;
    const am = r.lockAM ? '' : clean(r.am), pm = r.lockPM ? '' : clean(r.pm);
    if (am || pm) out[r.date] = { am, pm, ...(am && r.amLoc ? { amLoc: r.amLoc } : {}), ...(pm && r.pmLoc ? { pmLoc: r.pmLoc } : {}) };
  }
  return out;
}

/** Rows grouped by month for display: [{ ym: '2026-09', label: 'September 2026', items: [{ row, i }] }]. */
export function byMonth(rows: GridRow[]): { ym: string; label: string; items: { row: GridRow; i: number }[] }[] {
  const out: { ym: string; label: string; items: { row: GridRow; i: number }[] }[] = [];
  rows.forEach((row, i) => {
    const ym = row.date.slice(0, 7);
    let g = out[out.length - 1];
    if (!g || g.ym !== ym) {
      const label = new Date(ym + '-01T00:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      g = { ym, label, items: [] };
      out.push(g);
    }
    g.items.push({ row, i });
  });
  return out;
}

/** "Grace Liu" → "GL"; "Mary-Ann de la Cruz" → "MC". Used when no calendar initials are set. */
export function scholarInitials(name: string): string {
  const parts = name.split(',')[0].replace(/\(.*?\)/g, ' ').split(/[\s,]+/).map(p => p.replace(/[^A-Za-z]/g, '')).filter(Boolean);
  if (!parts.length) return '';
  const first = parts[0], last = parts.length > 1 ? parts[parts.length - 1] : '';
  return (first[0] + (last[0] ?? '')).toUpperCase();
}
