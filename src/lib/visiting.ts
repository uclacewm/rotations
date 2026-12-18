// Visiting onboarding: each visiting rotator's steps (src/data/visiting.ts) with a status, plus a
// Box folder link and notes. Done is the normal task checkmark (rot_docs task_state/<id>); waiting
// and not needed, the links and notes are in rot_docs kv/visiting_onboarding (coordinators only).
// Pure; no Supabase.
import { UCLA_HOLIDAYS } from '../data/holidays';
import { VISITING_PHASES, VISITING_STEPS } from '../data/visiting';
import type { ISODate, Rotator } from './rotators';
import { fmtDue, isVisitingType, monDay, visitingTasks, type Task, type TaskGroup, type TaskState } from './tasks';
import { addDays } from './weekly';

/** Saved per step: waiting on someone else, or not needed (counts as done). */
export type StepMark = 'waiting' | 'skipped';
export interface VisitingInfo {
  /** By task id */
  steps: Record<string, StepMark>;
  /** By rotator id */
  rotators: Record<string, { box?: string; notes?: string }>;
}
export const emptyVisitingInfo = (): VisitingInfo => ({ steps: {}, rotators: {} });

export type StepStatus = 'todo' | 'waiting' | 'done' | 'skipped';
export function stepStatus(taskId: string, state: TaskState, info: VisitingInfo): StepStatus {
  const mark = info.steps[taskId];
  if (mark === 'skipped') return 'skipped';
  if (state[taskId]) return 'done';
  return mark === 'waiting' ? 'waiting' : 'todo';
}

/** Checkmarks with "not needed" steps ticked, so they leave Home's To do. */
export function withSkipped(state: TaskState, info: VisitingInfo): TaskState {
  const out = { ...state };
  for (const [id, mark] of Object.entries(info.steps)) if (mark === 'skipped') out[id] = true;
  return out;
}

/** Steps waiting on someone else and not yet done: kept off Home's To do. */
export function waitingIds(state: TaskState, info: VisitingInfo): Set<string> {
  return new Set(Object.entries(info.steps).filter(([id, m]) => m === 'waiting' && !state[id]).map(([id]) => id));
}

/** The how-to for one of a rotator's step tasks (id vis-<key>-<rotator id>). */
export function stepHow(taskId: string, rotatorId: string | number): string {
  return VISITING_STEPS.find(s => taskId === `vis-${s.key}-${rotatorId}`)?.how ?? '';
}

export interface VisitingCard {
  rotator: Rotator;
  finished: boolean;
  /** Done or not needed */
  done: number;
  total: number;
  overdue: number;
  waiting: number;
  /** First step still to do (not waiting), by due date */
  next?: Task;
  phases: TaskGroup[];
}

/** Visiting rotators (current first by start date, then finished), each with steps grouped by phase. */
export function visitingCards(rotators: Rotator[], state: TaskState, info: VisitingInfo, today: ISODate): VisitingCard[] {
  return rotators.filter(r => isVisitingType((r.type || '').toLowerCase()))
    .map(r => {
      const tasks = visitingTasks(r);
      const st = (t: Task) => stepStatus(t.id, state, info);
      const open = tasks.filter(t => st(t) === 'todo').sort((a, b) => a.due.localeCompare(b.due));
      return {
        rotator: r,
        finished: (r.end || r.start || '') < today,
        done: tasks.filter(t => st(t) === 'done' || st(t) === 'skipped').length,
        total: tasks.length,
        overdue: open.filter(t => t.due < today).length,
        waiting: tasks.filter(t => st(t) === 'waiting').length,
        next: open[0],
        phases: VISITING_PHASES.map(p => ({ label: p, tasks: tasks.filter(t => t.milestone === p) })).filter(g => g.tasks.length),
      };
    })
    .sort((a, b) => (a.finished === b.finished ? (a.rotator.start || '').localeCompare(b.rotator.start || '') : a.finished ? 1 : -1));
}

/** GME needs the request 12 weeks before the start, with no exceptions. */
export const GME_DEADLINE_DAYS = 84;

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** Monday–Friday of Thanksgiving week (the fourth Thursday of November). */
export function thanksgivingWeek(year: number): [ISODate, ISODate] {
  const firstDow = new Date(year, 10, 1).getDay(); // 0 = Sunday
  const thu = 1 + ((4 - firstDow + 7) % 7) + 21;
  return [iso(year, 11, thu - 3), iso(year, 11, thu + 1)];
}
const overlaps = (a: ISODate, b: ISODate, from: ISODate, to: ISODate) => a <= to && b >= from;

/**
 * Warnings for a visiting rotator's dates (they don't block saving): less than 12 weeks to the
 * start (only when `checkDeadline`, i.e. a new rotator or a changed start), July–August
 * (fellowship onboarding), Thanksgiving week, the last two weeks of December, and any other
 * UCLA holiday during the rotation.
 */
export function visitingDateWarnings(start: ISODate, end: ISODate, today: ISODate, checkDeadline: boolean): string[] {
  if (!start) return [];
  const last = end && end >= start ? end : start;
  const out: string[] = [];
  if (checkDeadline && start < addDays(today, GME_DEADLINE_DAYS)) {
    out.push(`Starts in less than 12 weeks. GME needs the request 12 weeks before the start (by ${fmtDue(addDays(start, -GME_DEADLINE_DAYS))}), with no exceptions: reschedule if the AA and documents aren’t ready.`);
  }
  const y0 = +start.slice(0, 4), y1 = +last.slice(0, 4);
  const seasons: string[] = [];
  for (let y = y0; y <= y1; y++) {
    if (overlaps(start, last, iso(y, 7, 1), iso(y, 8, 31))) seasons.push(`July–August ${y} (fellowship onboarding)`);
    const [tf, tt] = thanksgivingWeek(y);
    if (overlaps(start, last, tf, tt)) seasons.push(`Thanksgiving week (${monDay(tf)} – ${monDay(tt)})`);
    if (overlaps(start, last, iso(y, 12, 18), iso(y + 1, 1, 1))) seasons.push(`the winter holidays (Dec 18 – Jan 1)`);
  }
  if (seasons.length) out.push(`Visiting rotations aren’t scheduled in ${seasons.join(', ')}.`);
  const seasonal = (d: ISODate) => +d.slice(5, 7) === 7 || +d.slice(5, 7) === 8 || d.slice(5) >= '12-18' || d.slice(5) === '01-01'
    || (() => { const [a, b] = thanksgivingWeek(+d.slice(0, 4)); return d >= a && d <= b; })();
  const other = Object.entries(UCLA_HOLIDAYS).filter(([d]) => d >= start && d <= last && !seasonal(d));
  if (other.length) out.push(`UCLA holiday${other.length > 1 ? 's' : ''} during the rotation (no clinic): ${other.map(([d, n]) => `${fmtDue(d)} (${n})`).join(', ')}.`);
  return out;
}
