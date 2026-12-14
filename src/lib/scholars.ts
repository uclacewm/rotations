// Public Cherng Scholar calendar (#/scholars). The planner publishes one public document
// (rot_docs public/scholar_calendar) with, per scholar, only calendar initials, a colour
// slot and approved clinic dates: no names, preceptors, locations or AM/PM. Scholars set to
// "Hide from public calendar" are left out. Pure functions only.
import { ACADEMIC_DAY, type Cohort, type CohortSession } from '../data/scholars';
import { scholarInitials } from './cherngSchedule';
import type { CherngMap, ISODate, Preassigned, Rotator } from './rotators';

export interface PublicScholar {
  /** "GL" (or "GLi" when two scholars in a cohort share initials) */
  initials: string;
  /** "2026–2027" (July–June) */
  cohort: string;
  /** Colour slot within the cohort, 0-based */
  color: number;
  /** Approved clinic dates */
  days: ISODate[];
}
export interface PublicScholarCalendar { updatedAt: string; scholars: PublicScholar[] }

export const SCHOLAR_COLORS = 8;

/** Program year (July–June) a date falls in: "2026–2027". */
export function cohortLabel(date: ISODate): string {
  const y = +date.slice(0, 4), m = +date.slice(5, 7);
  const start = m >= 7 ? y : y - 1;
  return `${start}–${start + 1}`;
}

const nameParts = (name: string) => name.split(',')[0].replace(/\(.*?\)/g, ' ').split(/\s+/).map(p => p.replace(/[^A-Za-z]/g, '')).filter(Boolean);

/**
 * Initials for a cohort: the scholar's own calendar initials, else first + last initial.
 * When two automatic ones match, more letters of the last name are added ("GLi", "GLe");
 * if they still match (same last name), a number is added.
 */
export function cohortInitials(scholars: { name: string; calendarInitials?: string }[]): string[] {
  const base = scholars.map(s => (s.calendarInitials?.trim() ? s.calendarInitials.trim().toUpperCase() : scholarInitials(s.name)));
  const out = [...base];
  const fixed = scholars.map(s => !!s.calendarInitials?.trim());
  const groups = new Map<string, number[]>();
  base.forEach((b, i) => groups.set(b, [...(groups.get(b) ?? []), i]));
  for (const [b, idx] of groups) {
    if (idx.length < 2) continue;
    const auto = idx.filter(i => !fixed[i]);
    for (let k = 2; k <= 6; k++) {
      const tries = auto.map(i => {
        const parts = nameParts(scholars[i].name);
        const last = parts.length > 1 ? parts[parts.length - 1] : '';
        return b + last.slice(1, k).toLowerCase();
      });
      const all = [...idx.filter(i => fixed[i]).map(i => base[i]), ...tries];
      if (new Set(all).size === all.length) { auto.forEach((i, j) => { out[i] = tries[j]; }); break; }
      if (k === 6) auto.forEach((i, j) => { out[i] = `${b}${j + 1}`; });
    }
  }
  return out;
}

/** The public document, rebuilt from all scholar records. */
export function scholarCalendar(rotators: Rotator[], now: Date): PublicScholarCalendar {
  const scholars = rotators.filter(r => r.type === 'cherng' && r.start && r.hidePublic !== true);
  const byCohort = new Map<string, Rotator[]>();
  for (const r of scholars) {
    const c = cohortLabel(r.start!);
    byCohort.set(c, [...(byCohort.get(c) ?? []), r]);
  }
  const out: PublicScholar[] = [];
  for (const [cohort, list] of [...byCohort].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.name.localeCompare(b.name));
    const initials = cohortInitials(list.map(r => ({ name: r.name, calendarInitials: typeof r.calendarInitials === 'string' ? r.calendarInitials : '' })));
    list.forEach((r, i) => {
      const pre = (r.preassigned as Record<ISODate, Preassigned> | undefined) ?? {};
      const days = Object.entries(pre).filter(([d, v]) => /^\d{4}-\d{2}-\d{2}$/.test(d) && v && (v.am || v.pm)).map(([d]) => d).sort();
      out.push({ initials: initials[i], cohort, color: i % SCHOLAR_COLORS, days });
    });
  }
  return { updatedAt: now.toISOString(), scholars: out };
}

/** Scholars with their sessions taken from the planner's session map (seed and records alike). */
export function withCherngDays(rotators: Rotator[], map: CherngMap): Rotator[] {
  const byId = new Map<string, Record<ISODate, Preassigned>>();
  for (const [k, v] of Object.entries(map)) {
    const i = k.lastIndexOf(':');
    const id = k.slice(0, i), date = k.slice(i + 1);
    byId.set(id, { ...(byId.get(id) ?? {}), [date]: { am: v.am || '', pm: v.pm || '' } });
  }
  return rotators.map(r => (r.type === 'cherng' ? { ...r, preassigned: byId.get(String(r.id)) ?? {} } : r));
}

/** True when two calendars would show the same thing (ignores the timestamp). */
export const sameCalendar = (a: PublicScholarCalendar | null, b: PublicScholarCalendar) => !!a && JSON.stringify(a.scholars) === JSON.stringify(b.scholars);

// ---------- page helpers ----------
export type EventKind = 'workshop' | 'case';
export interface CalEvent extends CohortSession { kind: EventKind; n: number }

/** Workshops and case reviews in date order, numbered within their kind. */
export function cohortEvents(c: Cohort): CalEvent[] {
  return [
    ...c.workshops.map((s, i) => ({ ...s, kind: 'workshop' as const, n: i + 1 })),
    ...c.caseReviews.map((s, i) => ({ ...s, kind: 'case' as const, n: i + 1 })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/** Placeholder Academic Day dates: the 1st and 2nd Thursdays of the program year (ids by year and order). */
export function academicPlaceholders(c: Cohort): CohortSession[] {
  const out: CohortSession[] = [];
  for (let y = +c.start.slice(0, 4), m = +c.start.slice(5, 7); `${y}-${String(m).padStart(2, '0')}` <= c.end.slice(0, 7); m === 12 ? (y++, m = 1) : m++) {
    const firstThu = 1 + ((4 - new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 7) % 7);
    for (const d of [firstThu, firstThu + 7]) {
      const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (date >= c.start && date <= c.end) out.push({ id: `${c.label.slice(0, 4)}-a${out.length + 1}`, date, time: ACADEMIC_DAY.time, format: 'zoom', title: '' });
    }
  }
  return out;
}

/** The year's Academic Day talks: the saved schedule, or placeholders until there is one. */
export const academicSessions = (c: Cohort): CohortSession[] => c.academic ?? academicPlaceholders(c);

/** Academic Day talks that take place (not cancelled), by date. */
export function academicOn(c: Cohort): Map<ISODate, CohortSession> {
  return new Map(academicSessions(c).filter(s => !s.cancelled).map(s => [s.date, s]));
}

/**
 * Talks shown on the public calendar: only saved talks with a speaker entered. Placeholder dates
 * (no saved schedule) and talks still being arranged stay in the Planner, so no one joins a Zoom
 * on a day with nothing scheduled.
 */
export function publicTalks(c: Cohort): Map<ISODate, CohortSession> {
  return new Map([...academicOn(c)].filter(([, s]) => !!c.academic && !!s.speaker?.trim()));
}

/** Dates an Academic Day talk takes place. */
export const academicDates = (c: Cohort): ISODate[] => [...academicOn(c).keys()].sort();

/** Months the calendar shows: the cohort's July–June, stretched to cover any later clinic day (extensions). */
export function cohortMonths(c: Cohort, scholars: PublicScholar[]): string[] {
  const last = [c.end, ...scholars.flatMap(s => s.days.slice(-1))].sort().slice(-1)[0];
  const out: string[] = [];
  for (let y = +c.start.slice(0, 4), m = +c.start.slice(5, 7); `${y}-${String(m).padStart(2, '0')}` <= last.slice(0, 7) && out.length < 36; m === 12 ? (y++, m = 1) : m++) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return out;
}

/** Scholars (initials + colour) with a clinic day on each date. */
export function clinicByDate(scholars: PublicScholar[]): Map<ISODate, PublicScholar[]> {
  const out = new Map<ISODate, PublicScholar[]>();
  for (const s of scholars) for (const d of s.days) out.set(d, [...(out.get(d) ?? []), s]);
  return out;
}

/** The day the detail card opens on: today if something is on, else the next date with something on, else the last one. */
export function defaultDay(dates: ISODate[], today: ISODate): ISODate {
  const sorted = [...new Set(dates)].sort();
  return sorted.find(d => d >= today) ?? sorted[sorted.length - 1] ?? today;
}
