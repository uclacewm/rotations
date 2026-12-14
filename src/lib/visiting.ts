// Visiting onboarding: each visiting rotator's steps (src/data/visiting.ts) with a status, plus a
// Box folder link and notes. Done is the normal task checkmark (rot_docs task_state/<id>); waiting
// and not needed, the links and notes are in rot_docs kv/visiting_onboarding (coordinators only).
// Pure; no Supabase.
import { VISITING_PHASES, VISITING_STEPS } from '../data/visiting';
import type { ISODate, Rotator } from './rotators';
import { isVisitingType, visitingTasks, type Task, type TaskGroup, type TaskState } from './tasks';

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
