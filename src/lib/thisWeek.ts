// This Week (the Planner's home page): talks and sessions this week, and who to send
// evaluations to. Pure; no Supabase.
import { TALK_LABEL, type Cohort } from '../data/scholars';
import { finishingInWeek, type EvalRow } from './evaluations';
import { RES_TYPES, type EvalSent } from './rotatorEmails';
import { lastDay, type ISODate, type Rotator, type SchedEntry } from './rotators';
import { academicSessions } from './scholars';
import type { TaskState } from './tasks';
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

/** Checklist tasks that sending the evaluation completes (the last-day follow-up stays). */
export const evalTaskIds = (rotatorId: string | number) => [`eval-wed-${rotatorId}`, `eval-${rotatorId}`, `vis-eval-${rotatorId}`];

/** Checkmarks with every sent rotator's evaluation tasks ticked. */
export function withEvalSent(state: TaskState, sent: EvalSent): TaskState {
  const out = { ...state };
  for (const id of Object.keys(sent)) for (const t of evalTaskIds(id)) out[t] = true;
  return out;
}
