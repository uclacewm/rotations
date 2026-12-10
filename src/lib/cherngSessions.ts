// Cherng Scholar workshops and case reviews by program year, as edited in Planner →
// Cherng Scholars → Sessions and published to rot_docs public/cherng_sessions (read by the
// public #/cherngscholars page and Training Hours). Until the first save, the built-in
// COHORTS in src/data/scholars.ts are used. Pure functions only.
import type { Cohort, CohortSession } from '../data/scholars';

export type SessionKind = 'workshop' | 'case';
export interface CherngSessionsDoc { updatedAt: string; cohorts: Cohort[] }

const byDate = (a: CohortSession, b: CohortSession) => a.date.localeCompare(b.date);
const listOf = (c: Cohort, kind: SessionKind) => (kind === 'workshop' ? c.workshops : c.caseReviews);

/** Session title without the "Acupuncture workshop 3:" prefix the built-in list carries. */
export const cleanTitle = (t: string) => t.replace(/^Acupuncture workshop \d+:\s*/i, '').trim();

/** Every session gets a stable id (built-in ones by year and order), sessions sorted by date, newest year first. */
export function normalizeCohorts(list: Cohort[]): Cohort[] {
  const fix = (c: Cohort, kind: SessionKind): CohortSession[] =>
    [...listOf(c, kind)].sort(byDate).map((s, i) => ({ ...s, id: s.id || `${c.label.slice(0, 4)}-${kind === 'workshop' ? 'w' : 'c'}${i + 1}` }));
  return list
    .map(c => ({
      ...c, workshops: fix(c, 'workshop'), caseReviews: fix(c, 'case'),
      ...(c.academic ? { academic: [...c.academic].sort(byDate).map((s, i) => ({ ...s, id: s.id || `${c.label.slice(0, 4)}-a${i + 1}` })) } : {}),
    }))
    .sort((a, b) => b.start.localeCompare(a.start));
}

/** A new, empty program year after the latest one (July 1 – June 30). */
export function nextCohort(list: Cohort[], today: string): Cohort {
  const latest = list.reduce((y, c) => Math.max(y, +c.label.slice(0, 4)), 0);
  const ty = +today.slice(0, 4), tm = +today.slice(5, 7);
  const y = latest ? latest + 1 : (tm >= 7 ? ty : ty - 1);
  return { label: `${y}–${y + 1}`, start: `${y}-07-01`, end: `${y + 1}-06-30`, workshops: [], caseReviews: [] };
}

export const newSessionId = () => 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Adds or replaces a session (matched by id) in the cohort; a session may switch kind. */
export function putSession(c: Cohort, kind: SessionKind, s: CohortSession): Cohort {
  const drop = (l: CohortSession[]) => l.filter(x => x.id !== s.id);
  const w = drop(c.workshops), r = drop(c.caseReviews);
  return kind === 'workshop'
    ? { ...c, workshops: [...w, s].sort(byDate), caseReviews: r }
    : { ...c, workshops: w, caseReviews: [...r, s].sort(byDate) };
}

export function removeSession(c: Cohort, id: string): Cohort {
  return { ...c, workshops: c.workshops.filter(s => s.id !== id), caseReviews: c.caseReviews.filter(s => s.id !== id) };
}

/** Replaces one year (by label) in the list, keeping the others. */
export function putCohort(list: Cohort[], c: Cohort): Cohort[] {
  return normalizeCohorts([...list.filter(x => x.label !== c.label), c]);
}

/** Topics as editable text: one per line, sub-points on lines starting with "- ". */
export function topicsText(t: CohortSession['topics']): string {
  return (t ?? []).flatMap(x => [x.text, ...(x.points ?? []).map(p => '- ' + p)]).join('\n');
}
export function parseTopics(text: string): CohortSession['topics'] {
  const out: NonNullable<CohortSession['topics']> = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const sub = line.match(/^[-•*]\s*(.+)$/);
    if (sub && out.length) (out[out.length - 1].points ??= []).push(sub[1].trim());
    else out.push({ text: sub ? sub[1].trim() : line });
  }
  return out;
}

/** Problems that stop a session from being saved (empty list = fine). */
export function sessionProblems(s: CohortSession, c: Cohort): string[] {
  const p: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) p.push('Pick a date.');
  else if (s.date < c.start || s.date > c.end) p.push(`The date is outside ${c.label} (${c.start} to ${c.end}).`);
  if (!s.time.trim()) p.push('Add the time, e.g. 5:30–9:00 PM.');
  if (!s.title.trim()) p.push('Add a title.');
  return p;
}
