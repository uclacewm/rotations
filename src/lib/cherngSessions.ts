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

/** The July–June program year a date falls in, empty. */
export function programYear(date: string): Cohort {
  const y = +date.slice(0, 4) - (+date.slice(5, 7) < 7 ? 1 : 0);
  return { label: `${y}–${y + 1}`, start: `${y}-07-01`, end: `${y + 1}-06-30`, workshops: [], caseReviews: [] };
}

/**
 * The year menu: the saved years plus this program year and the next one. A year not in the list
 * yet is empty ("not started") and nothing is saved for it until a session dated in it is saved.
 */
export function yearMenu(list: Cohort[], today: string): Cohort[] {
  const cur = programYear(today);
  const add = [cur, programYear(cur.end.slice(0, 4) + '-07-01')].filter(y => !list.some(c => c.label === y.label));
  return add.length ? normalizeCohorts([...list, ...add]) : list;
}
export const notStarted = (list: Cohort[], c: Cohort) => !list.some(x => x.label === c.label);
export const yearOptionLabel = (list: Cohort[], c: Cohort) => c.label + (notStarted(list, c) ? ' · not started' : '');

/** The menu year a date belongs to; undefined outside every listed year. */
export const yearOf = (menu: Cohort[], date: string) => menu.find(c => date >= c.start && date <= c.end);

/** Earliest and latest dates the menu covers (for date pickers and messages). */
export function menuRange(menu: Cohort[]): { min: string; max: string } {
  return { min: menu.reduce((m, c) => (c.start < m ? c.start : m), menu[0]?.start ?? ''), max: menu.reduce((m, c) => (c.end > m ? c.end : m), '') };
}

/**
 * Saves a session into the year its date falls in: the shown year, or another listed one (an
 * empty next year is created that way). Returns the years that change.
 */
export function placeSession(menu: Cohort[], from: Cohort, kind: SessionKind, s: CohortSession): Cohort[] {
  const to = yearOf(menu, s.date) ?? from;
  if (to.label === from.label) return [putSession(from, kind, s)];
  const had = [...from.workshops, ...from.caseReviews].some(x => x.id === s.id);
  return [...(had ? [removeSession(from, s.id!)] : []), putSession(to, kind, s)];
}

/** Same date one year later (Feb 29 → Feb 28). */
export const plusYear = (iso: string) => { const y = +iso.slice(0, 4) + 1; const md = iso.slice(5) === '02-29' ? '02-28' : iso.slice(5); return `${y}-${md}`; };

/** A year's workshops and case reviews copied into the next year: same titles and topics, dates a year later, no notes or cancellations. */
export function copyYear(prev: Cohort, to: Cohort): Cohort {
  const copy = (l: CohortSession[]) => l
    .map(({ cancelled: _c, note: _n, ...s }) => ({ ...s, id: newSessionId() + s.date.slice(5), date: plusYear(s.date) }))
    .filter(s => s.date >= to.start && s.date <= to.end);
  return { ...to, workshops: copy(prev.workshops), caseReviews: copy(prev.caseReviews) };
}

/**
 * Academic Day: the shown year's talks as edited. Talks dated in another listed year move into
 * that year's saved schedule (created if needed). Returns the years that change and how many
 * talks moved to each other year.
 */
export function placeTalks(menu: Cohort[], c: Cohort, talks: CohortSession[]): { changed: Cohort[]; moved: Record<string, number> } {
  const moved: Record<string, number> = {};
  const others = new Map<string, Cohort>();
  const here: CohortSession[] = [];
  for (const t of talks) {
    const to = yearOf(menu, t.date) ?? c;
    if (to.label === c.label) { here.push(t); continue; }
    const cur = others.get(to.label) ?? { ...to, academic: [...(to.academic ?? [])] };
    cur.academic = [...cur.academic!, t].sort(byDate);
    others.set(to.label, cur);
    moved[to.label] = (moved[to.label] ?? 0) + 1;
  }
  return { changed: [{ ...c, academic: here.sort(byDate) }, ...others.values()], moved };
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

/** Problems that stop a session from being saved (empty list = fine). Its date may be in any year of the menu. */
export function sessionProblems(s: CohortSession, menu: Cohort[]): string[] {
  const p: string[] = [];
  const { min, max } = menuRange(menu);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) p.push('Pick a date.');
  else if (!yearOf(menu, s.date)) p.push(`Pick a date from ${min} to ${max}.`);
  if (!s.time.trim()) p.push('Add the time, e.g. 5:30–9:00 PM.');
  if (!s.title.trim()) p.push('Add a title.');
  return p;
}
