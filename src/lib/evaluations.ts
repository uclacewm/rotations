// Evaluations: who finishes in a given week, which preceptors they worked with,
// and the CSV to import into the Qualtrics mailing list. Pure; no Supabase.
import { RES_TYPES } from './rotatorEmails';
import { rotatorTypeLabel, isRealProvider, lastDay, splitName, type ISODate, type Rotator, type SchedEntry } from './rotators';
import { addDays } from './weekly';

/** Qualtrics contact import columns. FirstName, LastName and Email are Qualtrics' own; the rest are embedded data. */
export const EVAL_CSV_HEADER = ['FirstName', 'LastName', 'Email', 'RotatorType', 'EndDate', 'Preceptors'] as const;

export interface EvalRow {
  rotator: Rotator;
  first: string;
  last: string;
  email: string;
  type: string;
  end: ISODate;
  preceptors: string[];
  /** Where the preceptors came from: an approved schedule, only drafts, or nothing saved yet. */
  source: 'approved' | 'draft' | 'none';
}

const sameId = (a: unknown, b: unknown) => String(a) === String(b);
const baseKey = (k = '') => k.replace(/-v\d+$/, '');

/**
 * Preceptors a rotator worked with, in order of first session. Uses the newest
 * approved version of each saved schedule; if none is approved, the newest drafts.
 * A shared slot ("Katie Hu / Ka-Kit Hui") counts for both.
 */
export function preceptorsFor(r: Rotator, history: SchedEntry[]): { preceptors: string[]; source: EvalRow['source'] } {
  const mine = history.filter(h => sameId(h.rotatorId, r.id));
  const approved = mine.filter(h => h.approved);
  const pool = approved.length ? approved : mine;
  if (!pool.length) return { preceptors: [], source: 'none' };
  // history is newest first, so the first entry per family is the one to use (or the highest version).
  const pick = new Map<string, SchedEntry>();
  for (const h of pool) {
    const k = baseKey(h.key || `${h.rotatorId}-${h.startDate}`);
    const cur = pick.get(k);
    if (!cur || (h.approved && (h.version || 1) > (cur.version || 1))) pick.set(k, h);
  }
  const rows = [...pick.values()].flatMap(h => h.resGrid || h.ms4Grid || []).sort((a, b) => a.date.localeCompare(b.date));
  const seen: string[] = [];
  for (const row of rows) for (const v of [row.am, row.pm]) {
    if (!isRealProvider(v) || v.startsWith('__')) continue;
    for (const n of v.split(' / ').map(x => x.trim())) if (n && !seen.includes(n)) seen.push(n);
  }
  return { preceptors: seen, source: approved.length ? 'approved' : 'draft' };
}

/** Rotators evaluated in Qualtrics (not MS4 or Cherng) whose last day falls Monday–Sunday of the week. */
export function finishingInWeek(monday: ISODate, rotators: Rotator[], history: SchedEntry[]): EvalRow[] {
  const sunday = addDays(monday, 6);
  return rotators
    .filter(r => RES_TYPES.has(r.type || '') && lastDay(r) >= monday && lastDay(r) <= sunday)
    .map(r => {
      const { first, last } = splitName(r.name);
      return { rotator: r, first, last, email: String(r.email ?? '').trim(), type: rotatorTypeLabel(r.type, r.specialty), end: lastDay(r), ...preceptorsFor(r, history) };
    })
    .sort((a, b) => a.end.localeCompare(b.end) || a.rotator.name.localeCompare(b.rotator.name));
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV for Qualtrics (Contacts → mailing list → Import). Preceptors are separated by "; ". */
export function evaluationCsv(rows: EvalRow[]): string {
  const lines = [EVAL_CSV_HEADER.join(',')];
  for (const r of rows) lines.push([r.first, r.last, r.email, r.type, r.end, r.preceptors.join('; ')].map(cell).join(','));
  return lines.join('\r\n') + '\r\n';
}
