// Cherng Scholar training hours: clinic half-days, acupuncture workshops and case reviews,
// counted over each scholar's program year (July 1 of the year they start to June 30, or
// their own last day when one is set). A session counts as completed once its date has
// passed, unless the coordinator marked it missed. Academic Day & Case Conferences is counted
// separately, as sessions attended (optional each time, at least 6 a year), and only when ticked.
// Pure functions only; the panel is src/components/TrainingHoursPanel.tsx, and the marks
// (missed sessions, attended Academic Days) live in rot_docs kv/cherng_missed.
import { ACADEMIC_DAY, COHORTS, TALK_LABEL, type Cohort } from '../data/scholars';
import type { CherngMap, ISODate, Rotator } from './rotators';
import { academicSessions, cohortLabel } from './scholars';
import { normalizeCohorts } from './cherngSessions';

/** Hours in one half-day clinic (8–12 or 1–5). */
export const CLINIC_HALF_HOURS = 4;
/** Clinical rotation requirement from the syllabus: 72 hours (18 half-day sessions). */
export const CLINIC_REQUIRED_HOURS = 72;

/** Marks per scholar: rotator id → key → true. For session keys ("ws:…", "cr:…", "2026-12-08:am") the
 *  mark means missed; for Academic Day keys ("ad:<talk id>") it means attended. */
export type MissedMap = Record<string, Record<string, true>>;

export type HourKind = 'clinic' | 'workshop' | 'case';
export interface HourItem {
  /** "2026-12-08:am" for clinic; "ws:<session id>" / "cr:<session id>" (ids survive a date change) */
  key: string;
  date: ISODate;
  kind: HourKind;
  label: string;
  hours: number;
}

export interface Tally { done: number; planned: number }
export interface HoursRow {
  id: string;
  name: string;
  /** Program year counted: July 1 → June 30 (or the scholar's own last day) */
  from: ISODate;
  to: ISODate;
  clinic: Tally;
  workshop: Tally;
  case: Tally;
  total: Tally;
  /** Past sessions marked missed */
  missed: number;
  items: HourItem[];
  /** Academic Day & Case Conferences: conferences held so far in the scholar's year, how many they attended, how many are left */
  academic: { held: AcademicItem[]; attended: number; ahead: number };
}

/** An Academic Day talk in a scholar's attendance list; key "ad:<talk id>" (survives a date change). */
export interface AcademicItem { key: string; date: ISODate; title: string; speaker?: string; label: string }

const NOT_PRECEPTOR = new Set(['', '__out__', '__locked__', '__conflict__', '__blocked__', 'Online Curriculum']);

/** Length of "5:30–9:00 PM" or "8:00 AM–12:00 PM" in hours (0 when it can't be read). */
export function sessionHours(time: string): number {
  const m = time.replace(/\s+/g, ' ').match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*[–—-]\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (!m) return 0;
  const mins = (h: string, mm: string | undefined, ap: string) => ((+h % 12) + (ap.toUpperCase() === 'PM' ? 12 : 0)) * 60 + +(mm ?? 0);
  const end = mins(m[4], m[5], m[6]);
  let start = mins(m[1], m[2], m[3] ?? m[6]);
  if (!m[3] && start > end) start = mins(m[1], m[2], 'AM'); // "11:00–1:00 PM"
  return end > start ? Math.round(((end - start) / 60) * 100) / 100 : 0;
}

/** The scholar's counted year: July 1 of their program year to June 30, or their own last day when set. */
export function programYear(r: Rotator): { label: string; from: ISODate; to: ISODate } | null {
  if (!r.start || !/^\d{4}-\d{2}-\d{2}$/.test(r.start)) return null;
  const label = cohortLabel(r.start);
  const y = +label.slice(0, 4);
  const to = r.end && /^\d{4}-\d{2}-\d{2}$/.test(r.end) ? r.end : `${y + 1}-06-30`;
  return { label, from: `${y}-07-01`, to };
}

const fmtDate = (iso: ISODate) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export { fmtDate as hoursDate };

/** Everything that counts toward one scholar's hours, in date order. */
export function scholarItems(r: Rotator, cherngMap: CherngMap, cohorts: Cohort[] = COHORTS): HourItem[] {
  const year = programYear(r);
  if (!year) return [];
  const inYear = (d: ISODate) => d >= year.from && d <= year.to;
  const items: HourItem[] = [];
  const prefix = `${r.id}:`;
  for (const [k, v] of Object.entries(cherngMap)) {
    if (!k.startsWith(prefix) || !v) continue;
    const date = k.slice(prefix.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !inYear(date)) continue;
    for (const half of ['am', 'pm'] as const) {
      const who = (v[half] ?? '').trim();
      if (NOT_PRECEPTOR.has(who)) continue;
      items.push({ key: `${date}:${half}`, date, kind: 'clinic', label: `Clinic ${half.toUpperCase()}${who === 'TBD' ? '' : ` · ${who}`}`, hours: CLINIC_HALF_HOURS });
    }
  }
  const cohort = normalizeCohorts(cohorts).find(c => c.label === year.label);
  if (cohort) {
    // Cancelled sessions count for no one; numbering matches the public page
    cohort.workshops.forEach((s, i) => {
      if (!s.cancelled && inYear(s.date) && s.date >= r.start!) items.push({ key: `ws:${s.id}`, date: s.date, kind: 'workshop', label: `Acupuncture workshop ${i + 1}`, hours: sessionHours(s.time) });
    });
    cohort.caseReviews.forEach((s, i) => {
      if (!s.cancelled && inYear(s.date) && s.date >= r.start!) items.push({ key: `cr:${s.id}`, date: s.date, kind: 'case', label: `Case review ${i + 1}`, hours: sessionHours(s.time) });
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

const zero = (): Tally => ({ done: 0, planned: 0 });

/** One row per scholar in the program year `label` ("2026–2027"), sorted by name. */
export function hoursRows(rotators: Rotator[], cherngMap: CherngMap, missed: MissedMap, today: ISODate, label: string, cohorts: Cohort[] = COHORTS): HoursRow[] {
  return rotators
    .filter(r => r.type === 'cherng' && programYear(r)?.label === label)
    .map(r => {
      const year = programYear(r)!;
      const items = scholarItems(r, cherngMap, cohorts);
      const off = missed[String(r.id)] ?? {};
      const cohort = normalizeCohorts(cohorts).find(c => c.label === label);
      const ad: AcademicItem[] = cohort
        ? academicSessions(cohort).filter(s => !s.cancelled && s.date >= year.from && s.date <= year.to && s.date >= r.start!)
          .map(s => ({ key: `ad:${s.id}`, date: s.date, title: s.title, label: TALK_LABEL[s.talk ?? 'academic'], ...(s.speaker ? { speaker: s.speaker } : {}) })).sort((a, b) => a.date.localeCompare(b.date))
        : [];
      const held = ad.filter(a => a.date < today);
      const academic = { held, attended: held.filter(a => off[a.key]).length, ahead: ad.length - held.length };
      const row: HoursRow = { id: String(r.id), name: r.name, from: year.from, to: year.to, clinic: zero(), workshop: zero(), case: zero(), total: zero(), missed: 0, items, academic };
      for (const it of items) {
        const past = it.date < today;
        if (past && off[it.key]) { row.missed++; continue; }
        for (const t of [row[it.kind], row.total]) {
          t.planned += it.hours;
          if (past) t.done += it.hours;
        }
      }
      return row;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Program years that have at least one scholar, newest first. */
export function hoursYears(rotators: Rotator[]): string[] {
  const set = new Set(rotators.filter(r => r.type === 'cherng').map(r => programYear(r)?.label).filter((l): l is string => !!l));
  return [...set].sort().reverse();
}

export const fmtHours = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1).replace(/\.0$/, ''));
const tallyText = (t: Tally) => `${fmtHours(t.done)} of ${fmtHours(t.planned)} h`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Report for leadership: plain text and a table that pastes into email. */
export function hoursReport(rows: HoursRow[], label: string, today: ISODate): { text: string; html: string } {
  const asOf = new Date(today + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const title = `Cherng Scholar training hours, ${label} (completed as of ${asOf}, of scheduled for the year)`;
  const head = ['Scholar', 'Clinic', 'Workshops', 'Case reviews', 'Total', 'Academic Day'];
  const adText = (r: HoursRow) => `${r.academic.attended} attended`;
  const cells = (r: HoursRow) => [r.name, tallyText(r.clinic), tallyText(r.workshop), tallyText(r.case), tallyText(r.total), adText(r)];
  const text = [title, '', ...rows.map(r => `${r.name}: ${tallyText(r.total)} (clinic ${tallyText(r.clinic)}, ${CLINIC_REQUIRED_HOURS} h required; workshops ${tallyText(r.workshop)}; case reviews ${tallyText(r.case)}); Academic Day ${adText(r)}, at least ${ACADEMIC_DAY.minimum} expected`)].join('\n');
  const td = 'border:1px solid #cfd6de;padding:6px 10px;text-align:left;';
  const html = `<p style="margin:0 0 8px;font-family:Arial,sans-serif;font-size:14px;"><b>${esc(title)}</b></p>`
    + `<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;"><thead><tr>${head.map(h => `<th style="${td}background:#eef3f8;">${h}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map(r => `<tr>${cells(r).map((c, i) => `<td style="${td}${i === 4 ? 'font-weight:bold;' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    + `<p style="margin:8px 0 0;font-family:Arial,sans-serif;font-size:12px;color:#555;">Clinic half-day = ${CLINIC_HALF_HOURS} h; clinical rotation requires ${CLINIC_REQUIRED_HOURS} h. Missed and cancelled sessions are not counted. Academic Day & Case Conferences is optional each time, with at least ${ACADEMIC_DAY.minimum} expected during the year.</p>`;
  return { text, html };
}
