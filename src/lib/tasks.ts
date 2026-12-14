// Home and Visiting Onboarding: coordinator to-dos generated from rotator dates.
// Pure; ported from public/legacy/js/planner-app.js (getSchedulingTasks, getVisitingTasks,
// renderPlanningTab, renderVisitingTab). Task ids are unchanged, so checkmarks saved by the
// legacy planner (rot_docs task_state/<id> = { done }) still apply.
import { VISITING_PHASES, VISITING_STEPS, type StepDue } from '../data/visiting';
import { type ISODate, type Rotator } from './rotators';
import { addDays, mondayOf } from './weekly';

export type TaskCategory = 'scheduling' | 'eval' | 'visiting' | 'recording';
export interface Task {
  id: string;
  label: string;
  due: ISODate;
  /** Rotator name, or the clinic week for the weekly provider email */
  rotName: string;
  category: TaskCategory;
  milestone?: string;
  /** Zoom recording tasks: the Box folder it goes to (see recordings.ts) */
  folder?: 'talks' | 'caseReviews';
}
export type TaskState = Record<string, boolean>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
/** 2099-03-05 → Mar 5 */
export const monDay = (iso: ISODate) => `${MONTHS[at(iso).getMonth()]} ${at(iso).getDate()}`;
/** 2099-03-05 → Thu Mar 5 */
export const fmtDue = (iso: ISODate) => (iso ? `${DOWS[at(iso).getDay()]} ${monDay(iso)}` : '');

/** Wednesday of the week before the date's week. */
export const wednesdayBefore = (iso: ISODate) => addDays(mondayOf(iso), -5);
/** Monday one full week before the start's week (legacy: daysToMonday + 7). */
const mondayWeekBefore = (iso: ISODate) => addDays(mondayOf(iso), -7);

export const isVisitingType = (t?: string) => t === 'visiting' || t === 'external';

/** Scattered rotators' session dates (dateSessions and dates), deduplicated and sorted. */
export function sessionDateList(r: Rotator): ISODate[] {
  return [...new Set([...(r.dateSessions ?? []).map(s => s.date), ...(r.dates ?? [])])].filter(Boolean).sort();
}

/** Scheduling and evaluation tasks for one rotator. */
export function schedulingTasks(r: Rotator, today: ISODate): Task[] {
  if (!r.start) return [];
  const id = r.id, rotName = r.name;
  const isMs4 = (r.type || '').toLowerCase() === 'ms4';
  const dates = sessionDateList(r);
  const tasks: Task[] = [];
  if (dates.length) {
    // One rotator email per week with upcoming sessions, due the Wednesday before that week
    const last = dates[dates.length - 1];
    const weeks = new Set<ISODate>();
    for (const date of dates.filter(d => d >= today)) {
      const wed = wednesdayBefore(date);
      if (!weeks.has(wed)) {
        weeks.add(wed);
        tasks.push({ id: `rot-email-${id}-${date}`, label: `Send rotator email (session ${monDay(date)})`, due: wed, rotName, category: 'scheduling' });
      }
      if (date === last && !isMs4) { // MS4 evaluations go through MyCourses
        tasks.push({ id: `eval-wed-${id}`, label: `Send evaluation reminder (last session ${monDay(date)})`, due: wed, rotName, category: 'eval' });
        tasks.push({ id: `eval-day-${id}`, label: 'Evaluation reminder follow-up (last session today)', due: date, rotName, category: 'eval' });
      }
    }
    return tasks;
  }
  const provEmail = mondayWeekBefore(r.start);
  tasks.push({ id: `draft-${id}`, label: 'Draft schedule', due: addDays(r.start, -14), rotName, category: 'scheduling' });
  // Visiting rotators get their first-day email and evaluation reminder from the onboarding steps.
  if (isVisitingType((r.type || '').toLowerCase())) return tasks;
  tasks.push({ id: `rot-email-${id}`, label: 'Send rotator email', due: addDays(provEmail, 2), rotName, category: 'scheduling' });
  if (isMs4) tasks.push({ id: `mycourses-${id}`, label: 'Update evaluators on MyCourses', due: r.start, rotName, category: 'scheduling' });
  else if (r.end) tasks.push({ id: `eval-${id}`, label: 'Send evaluation reminder', due: addDays(r.end, -3), rotName, category: 'eval' });
  return tasks;
}

/** When a visiting step is due, for a rotation from start to end. */
function stepDue(due: StepDue, start: ISODate, end: ISODate): ISODate {
  if (due === 'lastDay') return end;
  if (due === 'lastWeek') { const mon = mondayOf(end); return mon > start ? mon : start; }
  return 'weeksBefore' in due ? addDays(start, -due.weeksBefore * 7) : addDays(start, due.daysAfterStart);
}

/** Onboarding steps for a visiting rotator (src/data/visiting.ts), dated from the start and end. */
export function visitingTasks(r: Rotator): Task[] {
  if (!r.start) return [];
  const start = r.start, end = r.end || r.start;
  return VISITING_STEPS.map(s => ({
    id: `vis-${s.key}-${r.id}`, label: s.label, due: stepDue(s.due, start, end), rotName: r.name,
    category: 'visiting' as const, milestone: VISITING_PHASES[s.phase],
  }));
}

/** Last day still ahead for a rotator: its last upcoming session, else its end (or start). */
function lastActiveDay(r: Rotator, today: ISODate): ISODate {
  const future = sessionDateList(r).filter(d => d >= today);
  return future.length ? future[future.length - 1] : r.end || r.start || '';
}

/**
 * Every task for rotators that aren't finished, plus one "weekly provider email"
 * per clinic week (due the Thursday of the week before), sorted by due date.
 * Legacy also made provider-email tasks for finished block rotators; those are left out.
 */
export function planningTasks(rotators: Rotator[], today: ISODate): Task[] {
  const current = rotators.filter(r => r.start && lastActiveDay(r, today) >= today);
  const tasks = current.flatMap(r => [
    ...schedulingTasks(r, today),
    ...(isVisitingType((r.type || '').toLowerCase()) ? visitingTasks(r) : []),
  ]);
  const provWeeks = new Map<ISODate, ISODate>(); // Monday of the week before → clinic week Monday
  for (const r of current) {
    const dates = sessionDateList(r);
    if (dates.length) {
      for (const d of dates.filter(x => x >= today)) {
        const wed = wednesdayBefore(d);
        if (!provWeeks.has(addDays(wed, -2))) provWeeks.set(addDays(wed, -2), addDays(wed, 5));
      }
    } else if (!provWeeks.has(mondayWeekBefore(r.start!))) {
      provWeeks.set(mondayWeekBefore(r.start!), mondayOf(r.start!));
    }
  }
  // Sent on the Thursday before the clinic week; the id keeps the Monday so saved checkmarks still apply.
  for (const [key, wk] of provWeeks) {
    tasks.push({ id: `prov-email-week-${key}`, label: 'Send weekly provider email', due: addDays(key, 3), rotName: `${monDay(wk)} – ${monDay(addDays(wk, 4))}`, category: 'scheduling' });
  }
  return tasks.sort((a, b) => a.due.localeCompare(b.due));
}

export type Urgency = 'done' | 'overdue' | 'soon' | 'upcoming';
/** Overdue before today; "soon" within the next two days. */
export function urgency(due: ISODate, done: boolean, today: ISODate): Urgency {
  if (done) return 'done';
  if (due < today) return 'overdue';
  return due <= addDays(today, 2) ? 'soon' : 'upcoming';
}

/** "Overdue", "This week (Mar 2–Mar 8)" or "Week of Mar 9–Mar 15". */
export function weekLabel(due: ISODate, today: ISODate): string {
  const mon = mondayOf(due), thisMon = mondayOf(today);
  if (mon < thisMon) return 'Overdue';
  const range = `${monDay(mon)}–${monDay(addDays(mon, 6))}`;
  return mon === thisMon ? `This week (${range})` : `Week of ${range}`;
}

export interface TaskGroup { label: string; tasks: Task[] }
const group = (tasks: Task[], today: ISODate): TaskGroup[] => {
  const out: TaskGroup[] = [];
  for (const t of tasks) {
    const label = weekLabel(t.due, today);
    const g = out.find(x => x.label === label);
    if (g) g.tasks.push(t); else out.push({ label, tasks: [t] });
  }
  return out;
};

/** Open tasks due within two weeks (by week), later open tasks (by week), and completed ones. */
export function bucketTasks(tasks: Task[], state: TaskState, today: ISODate) {
  const soon = addDays(today, 14);
  const open = tasks.filter(t => !state[t.id]);
  return {
    upcoming: group(open.filter(t => t.due <= soon), today),
    later: group(open.filter(t => t.due > soon), today),
    laterCount: open.filter(t => t.due > soon).length,
    done: tasks.filter(t => state[t.id]),
  };
}

export function overdueCount(tasks: Task[], state: TaskState, today: ISODate): number {
  return tasks.filter(t => !state[t.id] && t.due < today).length;
}
