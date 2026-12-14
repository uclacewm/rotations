// Home (the Planner's first page): what needs the coordinator (tasks due by the end of this
// week, evaluations to send), what's coming up, and what's happening in a week (talks and
// sessions). Pure; no Supabase.
import { TALK_LABEL, type Cohort } from '../data/scholars';
import { finishingInWeek, type EvalRow } from './evaluations';
import { RES_TYPES, type EvalSent } from './rotatorEmails';
import { lastDay, type ISODate, type Rotator, type SchedEntry } from './rotators';
import { academicSessions } from './scholars';
import { monDay, weekLabel, type Task, type TaskGroup, type TaskState } from './tasks';
import { addDays, mondayOf } from './weekly';

export interface WeekEvent {
  date: ISODate;
  time: string;
  format: 'in-person' | 'zoom';
  /** "Academic Day", "Case Conference", "Cherng workshop 3", "Cherng case review 2" */
  kind: string;
  /** Talk or session title; empty when no talk is entered yet */
  title: string;
  speaker?: string;
  cancelled?: boolean;
  /** Planner panel that edits it */
  panel: 'academic' | 'cherng';
}

/** Academic Day talks, case conferences and Cherng sessions from Monday to Sunday of the week, in date order. */
export function weekEvents(cohorts: Cohort[], monday: ISODate): WeekEvent[] {
  const sunday = addDays(monday, 6);
  const inWeek = (d: ISODate) => d >= monday && d <= sunday;
  const out: WeekEvent[] = [];
  for (const c of cohorts) {
    if (c.end < monday || c.start > sunday) continue;
    for (const s of academicSessions(c)) {
      if (inWeek(s.date)) out.push({ date: s.date, time: s.time, format: s.format, kind: TALK_LABEL[s.talk ?? 'academic'], title: s.title, speaker: s.speaker, cancelled: s.cancelled, panel: 'academic' });
    }
    c.workshops.forEach((s, i) => {
      if (inWeek(s.date)) out.push({ date: s.date, time: s.time, format: s.format, kind: `Cherng workshop ${i + 1}`, title: s.title, cancelled: s.cancelled, panel: 'cherng' });
    });
    c.caseReviews.forEach((s, i) => {
      if (inWeek(s.date)) out.push({ date: s.date, time: s.time, format: s.format, kind: `Cherng case review ${i + 1}`, title: s.title, cancelled: s.cancelled, panel: 'cherng' });
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || startMinutes(a.time) - startMinutes(b.time));
}

/** Minutes after midnight that a time like "12:10–1:00 PM", "9:00 AM" or "5:30–9:00 PM" starts; unknown last. */
export function startMinutes(time: string): number {
  const m = /^(\d{1,2})(?::(\d{2}))?/.exec(time.trim());
  if (!m) return 24 * 60;
  const h = +m[1] % 12, min = +(m[2] ?? 0);
  // The start's AM/PM: its own if given, else the range's; a start hour above the end hour crosses noon ("11:00–1:00 PM").
  const own = /^\d{1,2}(?::\d{2})?\s*([AP]M)/i.exec(time.trim())?.[1];
  const end = /([AP]M)\s*$/i.exec(time.trim())?.[1];
  const endH = +(/[–-]\s*(\d{1,2})/.exec(time)?.[1] ?? 0) % 12;
  const pm = own ? own.toUpperCase() === 'PM' : end?.toUpperCase() === 'PM' && !(endH < h);
  return (pm ? h + 12 : h) * 60 + min;
}

/** How far back a finished rotator with no evaluation sent keeps showing. */
export const EVAL_LOOKBACK_DAYS = 28;

export interface EvalDue extends EvalRow { sent?: ISODate }

/**
 * Who to send evaluations to: everyone finishing this week (sent or not), plus anyone who
 * finished in the last four weeks and hasn't been sent one (or was sent one this week). Oldest first.
 */
export function evaluationsDue(rotators: Rotator[], history: SchedEntry[], sent: EvalSent, today: ISODate): EvalDue[] {
  const monday = mondayOf(today);
  const earliest = addDays(monday, -EVAL_LOOKBACK_DAYS);
  // Sent this week still shows (with its date), so a row doesn't vanish the moment it's sent.
  const open = (r: Rotator) => { const d = sent[String(r.id)]; return !d || d >= monday; };
  const missed: Rotator[] = rotators.filter(r => RES_TYPES.has(r.type || '') && open(r) && lastDay(r) >= earliest && lastDay(r) < monday);
  const rows: EvalRow[] = [];
  // finishingInWeek builds each row (names, email, preceptors); call it per week that holds a missed rotator.
  for (let wk = earliest; wk < monday; wk = addDays(wk, 7)) {
    rows.push(...finishingInWeek(wk, missed, history));
  }
  rows.push(...finishingInWeek(monday, rotators, history));
  return rows.map(r => ({ ...r, sent: sent[String(r.rotator.id)] }));
}

/** Reminder tasks that sending the evaluation completes (the last-day follow-up stays). */
export const evalTaskIds = (rotatorId: string | number) => [`eval-wed-${rotatorId}`, `eval-${rotatorId}`, `vis-eval-${rotatorId}`];

/** Checkmarks with every sent rotator's evaluation tasks ticked. */
export function withEvalSent(state: TaskState, sent: EvalSent): TaskState {
  const out = { ...state };
  for (const id of Object.keys(sent)) for (const t of evalTaskIds(id)) out[t] = true;
  return out;
}

/** The Planner page where a task gets done, for its "Open" button. */
export function taskPanel(t: Task): { panel: string; label: string } | null {
  if (t.id.startsWith('prov-email')) return { panel: 'weekly', label: 'Weekly Email' };
  if (t.id.startsWith('rot-email') || t.category === 'eval') return { panel: 'emails', label: 'Rotator Emails' };
  if (t.id.startsWith('draft-')) return { panel: 'schedule', label: 'Draft Schedule' };
  if (t.id.startsWith('mycourses-')) return { panel: 'rotators', label: 'Rotators' };
  if (t.category === 'visiting') return { panel: 'visiting', label: 'Visiting Onboarding' };
  if (t.category === 'recording') return t.folder === 'caseReviews' ? { panel: 'cherng', label: 'Cherng Scholars' } : { panel: 'academic', label: 'Academic Day' };
  return null;
}

/** "This week (Dec 14–18)", "Next week (Dec 21–25)" or "Week of Dec 28 – Jan 1" (Mon–Fri). */
export function weekHeading(monday: ISODate, today: ISODate): string {
  const range = `${monDay(monday)} – ${monDay(addDays(monday, 4))}`;
  const thisMon = mondayOf(today);
  if (monday === thisMon) return `This week · ${range}`;
  if (monday === addDays(thisMon, 7)) return `Next week · ${range}`;
  if (monday === addDays(thisMon, -7)) return `Last week · ${range}`;
  return `Week of ${range}`;
}

export interface HomeTasks {
  /** Open tasks due by Sunday of this week (overdue first, as they sort by due date) */
  needs: Task[];
  /** Open tasks after this week, by week */
  comingUp: TaskGroup[];
  comingUpCount: number;
  /** Ticked tasks, most recent due first */
  done: Task[];
}

/**
 * Splits tasks for Home. Evaluation reminder tasks of rotators already listed under
 * "Evaluations to send" are left out (that row is where they get sent), so nothing shows twice.
 */
export function homeTasks(tasks: Task[], state: TaskState, evals: EvalDue[], today: ISODate): HomeTasks {
  const shown = new Set(evals.flatMap(r => evalTaskIds(r.rotator.id)));
  const sunday = addDays(mondayOf(today), 6);
  const open = tasks.filter(t => !state[t.id] && !shown.has(t.id));
  const after = open.filter(t => t.due > sunday);
  const comingUp: TaskGroup[] = [];
  for (const t of after) {
    const mon = mondayOf(t.due);
    const label = mon === addDays(mondayOf(today), 7) ? `Next week (${monDay(mon)}–${monDay(addDays(mon, 6))})` : weekLabel(t.due, today);
    const g = comingUp.find(x => x.label === label);
    if (g) g.tasks.push(t); else comingUp.push({ label, tasks: [t] });
  }
  return {
    needs: open.filter(t => t.due <= sunday),
    comingUp,
    comingUpCount: after.length,
    done: tasks.filter(t => state[t.id]).sort((a, b) => b.due.localeCompare(a.due)),
  };
}

/** "3 to do · 2 rotators · 1 talk or session" for the top of Home. */
export function homeSummary(toDo: number, rotators: number, events: number): string {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return [
    toDo ? n(toDo, 'thing to do', 'things to do') : 'Nothing due',
    n(rotators, 'rotator', 'rotators'),
    n(events, 'talk or session', 'talks and sessions'),
  ].join(' · ');
}
